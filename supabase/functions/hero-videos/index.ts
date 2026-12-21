import { withCors } from "../_shared/cors.ts";
import { readJsonBounded } from "../_shared/request.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { cacheTtlHours, pickVideos, sanitizeCached, type HeroVideo, type YtSearchItem } from "./filter.ts";

// วิดีโอแนะนำล่าสุดต่อฮีโร่จาก YouTube Data API (ฝั่งเซิร์ฟเวอร์เท่านั้น)
// Secrets: YOUTUBE_API_KEY (จำเป็น), YOUTUBE_CACHE_TTL_HOURS (ไม่บังคับ, ค่าเริ่มต้น 48, ต่ำสุด 36: ดู cacheTtlHours ใน filter.ts)
// แคชในตาราง hero_video_cache (migration 20261013) ลบแถวเพื่อบังคับรีเฟรชได้โดยไม่ต้อง deploy
// Deploy ด้วย verify_jwt = false (2026-12-02): Cloudflare Worker (/api/sb?t=hero_videos) เรียกด้วย publishable key ซึ่งไม่ใช่ JWT
// ความเสี่ยงเท่าเดิม: anon key อยู่ในหน้าเว็บอยู่แล้ว ฟังก์ชันอ่านเฉพาะข้อมูลสาธารณะ ยิง YouTube ได้ไม่เกินจำนวนฮีโร่ต่อรอบแคช + cooldown

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  // ให้เบราว์เซอร์จำผล preflight (ไม่ใส่ = 5 วินาที ทำให้ทุกการเรียกกลายเป็น OPTIONS + POST สองครั้งของฟังก์ชัน); Chrome จำกัดที่ 2 ชม., Firefox 24 ชม.
  "Access-Control-Max-Age": "86400",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const COOLDOWN_MS = 30 * 60 * 1000; // หลัง quota เต็ม/key ใช้ไม่ได้ ไม่ยิงซ้ำถี่ๆ (ต่อ instance)
let cooldownUntil = 0;
const inflight = new Map<string, Promise<Result>>(); // ฮีโร่เดียวกันที่แคชหมดพร้อมกัน ยิง YouTube ครั้งเดียว

type Cached = { videos: HeroVideo[]; fetchedAt: string };
type Result = { status: "ok"; videos: HeroVideo[]; fetchedAt: string; stale: boolean } | { status: "not_configured" | "unavailable" };

const ttlMs = () => cacheTtlHours(Deno.env.get("YOUTUBE_CACHE_TTL_HOURS")) * 3600 * 1000;

// ลดคำขอ REST ต่อการเรียก (เดิมทุก POST อ่าน heroes + hero_video_cache เสมอ): จำแถวฮีโร่ (ข้อมูลสาธารณะ ไม่ค่อยเปลี่ยน)
// และผลวิดีโอที่ยัง "สด" ไว้ในหน่วยความจำของ instance หายเมื่อ cold start ซึ่งปลอดภัย แค่กลับไปอ่านตารางตามเดิม
// ไม่จำผลที่หมดอายุ เพื่อให้การตัดสินใจรีเฟรช (ยิง YouTube) ยังอิงแถวในตารางเสมอ
const HERO_MEMO_MS = 6 * 3600 * 1000;
const VIDEO_MEMO_MS = 30 * 60 * 1000;
type HeroRow = { id: string; name: string; name_th: string | null };
const heroMemo = new Map<string, { hero: HeroRow; exp: number }>();
const videoMemo = new Map<string, { cached: Cached; exp: number }>();
const rememberFresh = (heroId: string, cached: Cached) => {
  const exp = Math.min(Date.now() + VIDEO_MEMO_MS, Date.parse(cached.fetchedAt) + ttlMs());
  if (exp > Date.now()) videoMemo.set(heroId, { cached, exp });
};

Deno.serve(withCors(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const parsed = await readJsonBounded(req, 4_096);
  if (!parsed.ok) return json({ error: parsed.reason === "too_large" ? "payload too large" : "bad request" }, parsed.reason === "too_large" ? 413 : 400);
  const slug = parsed.value && typeof parsed.value === "object" && !Array.isArray(parsed.value)
    ? (parsed.value as { slug?: unknown }).slug
    : undefined;
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) return json({ error: "invalid slug" }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  let hero: HeroRow;
  const hm = heroMemo.get(slug);
  if (hm && hm.exp > Date.now()) {
    hero = hm.hero;
  } else {
    // อ่านฮีโร่ด้วย anon key เสมอ (heroes อ่านได้ทุกคน) ไม่ส่ง Authorization ของผู้เรียกต่อ: คำขอจาก Worker ไม่มี JWT
    // รับเฉพาะ slug ที่มีจริง จึงยิง YouTube ได้ไม่เกินจำนวนฮีโร่ต่อรอบแคช
    const sb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data } = await sb.from("heroes").select("id, name, name_th").eq("slug", slug).maybeSingle();
    if (!data) return json({ error: "hero not found" }, 404); // ไม่จำผลว่าง: slug ที่ไม่มีจริงยังถูกเช็กกับตารางทุกครั้งเหมือนเดิม
    hero = data as HeroRow;
    heroMemo.set(slug, { hero, exp: Date.now() + HERO_MEMO_MS });
  }

  const vm = videoMemo.get(hero.id);
  if (vm && vm.exp > Date.now()) return json({ status: "ok", ...vm.cached, stale: false });

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: row } = await admin.from("hero_video_cache").select("videos, fetched_at").eq("hero_id", hero.id).maybeSingle();
  const cached: Cached | null = row ? { videos: row.videos as HeroVideo[], fetchedAt: row.fetched_at as string } : null;

  if (cached && Date.now() - Date.parse(cached.fetchedAt) < ttlMs()) {
    rememberFresh(hero.id, cached);
    return json({ status: "ok", ...cached, stale: false });
  }

  // แคชหมดอายุ/ยังไม่มี: ถ้ายิง YouTube ไม่ได้ให้ใช้ของเก่า (stale) ดีกว่าหน้าว่าง
  const fallback = (status: "not_configured" | "unavailable"): Result =>
    cached ? { status: "ok", ...cached, stale: true } : { status };

  const heroId = hero.id;
  let p = inflight.get(heroId);
  if (!p) {
    p = (async (): Promise<Result> => {
      if (!Deno.env.get("YOUTUBE_API_KEY")?.trim()) return fallback("not_configured");
      if (Date.now() < cooldownUntil) return fallback("unavailable");

      // A per-isolate promise avoids duplicate work locally; this database lease
      // also prevents separate Edge Function instances from refreshing together.
      const owner = crypto.randomUUID();
      const { data: acquired, error: acquireError } = await admin.rpc("try_acquire_hero_video_refresh_lock", {
        p_hero_id: heroId,
        p_owner: owner,
        p_lease_seconds: 180,
      });
      if (acquireError) {
        console.error("hero-videos refresh lease acquire failed", acquireError.message);
        return fallback("unavailable");
      }
      if (acquired !== true) return fallback("unavailable");

      try {
        return await refresh(hero, cached, admin, fallback);
      } finally {
        const { error: releaseError } = await admin.rpc("release_hero_video_refresh_lock", {
          p_hero_id: heroId,
          p_owner: owner,
        });
        if (releaseError) console.error("hero-videos refresh lease release failed", releaseError.message);
      }
    })().finally(() => inflight.delete(heroId));
    inflight.set(heroId, p);
  }
  const result: Result = await p;
  if (result.status === "ok" && !result.stale) rememberFresh(heroId, { videos: result.videos, fetchedAt: result.fetchedAt });
  return json(result);
}, ["POST"]));

async function refresh(
  hero: { id: string; name: string; name_th: string | null },
  old: Cached | null,
  // deno-lint-ignore no-explicit-any
  admin: { from: (t: string) => any },
  fallback: (s: "not_configured" | "unavailable") => Result,
): Promise<Result> {
  const key = Deno.env.get("YOUTUBE_API_KEY")?.trim();
  if (!key) return fallback("not_configured");
  if (Date.now() < cooldownUntil) return fallback("unavailable");

  const query = `${hero.name} ROV`;
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    order: "date",
    maxResults: "50",
    q: query,
    relevanceLanguage: "th",
    regionCode: "TH",
  });
  let res: Response;
  try {
    // key ส่งผ่าน header ไม่ใส่ใน URL เพื่อไม่ให้หลุดลง log
    res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, { headers: { "x-goog-api-key": key } });
  } catch (e) {
    console.error("hero-videos fetch failed", e instanceof Error ? e.message : "unknown");
    return fallback("unavailable");
  }
  if (!res.ok) {
    let reason = "";
    try {
      reason = (await res.json())?.error?.errors?.[0]?.reason ?? "";
    } catch { /* not json */ }
    console.error("hero-videos YouTube error", res.status, reason);
    cooldownUntil = Date.now() + COOLDOWN_MS; // quota (403 quotaExceeded) หรือ key/คำขอผิด: อย่ายิงซ้ำทันที
    return fallback("unavailable");
  }

  const data = await res.json();
  const names = [hero.name, hero.name_th ?? ""];
  const videos = pickVideos((data.items ?? []) as YtSearchItem[], names);
  const fetchedAt = new Date().toISOString();
  // ผลว่างก็แคช (ไม่เผาโควต้าซ้ำ) แต่ไม่ทับของเก่าที่มีวิดีโอ ถ้าครั้งนี้กรองแล้วไม่เหลือเลย
  // ของเก่าที่เก็บไว้ต้องยังผ่านกติกาปัจจุบัน (ไทย/ไม่มีคำต้องห้ามใน title) ไม่งั้นคลิปที่เคยหลุดมาจะค้างในแคชต่อไป
  const oldKept = old ? sanitizeCached(old.videos, names) : [];
  const keepOld = videos.length === 0 && oldKept.length > 0;
  const finalVideos = keepOld ? oldKept : videos;
  const { error } = await admin
    .from("hero_video_cache")
    .upsert({ hero_id: hero.id, query, videos: finalVideos, fetched_at: fetchedAt });
  if (error) console.error("hero-videos cache write failed", error.message);
  return { status: "ok", videos: finalVideos, fetchedAt, stale: false };
}
