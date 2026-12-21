import { withCors } from "../_shared/cors.ts";
import { readJsonBounded } from "../_shared/request.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { r2Fetch, type R2Config } from "../_shared/r2.ts";
import { avatarKey, avatarPublicUrl, ownAvatarKey } from "../_shared/avatarKey.ts";
import { coverKey, coverPublicUrl, ownCoverKey } from "../_shared/coverKey.ts";

// Avatar upload with moderation.
// Clients cannot write avatars or profiles.avatar_url directly (no storage access +
// column-level UPDATE revoked), so every avatar goes through this function:
//   validate (size + magic bytes) -> Gemini vision moderation (fail closed) -> store in Cloudflare R2 -> update profile.
// R2 credentials are Supabase function secrets (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME,
// R2_PUBLIC_BASE_URL); see docs/r2-uploads.md.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

const MAX_BYTES = 500_000; // decoded size
const MODERATION_TIMEOUT_MS = 20_000;
const COOLDOWN_MS = 20_000;
const RETRYABLE = new Set([500, 503, 504]);
const BLOCKED_FINISH = new Set(["SAFETY", "IMAGE_SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cleanModel = (m: string) => m.trim().replace(/^models\//, "");

const MODERATION_PROMPT =
  "You are a content moderator for PUBLIC profile pictures in a mobile-game community app whose users include teenagers. " +
  "Decide whether this image is acceptable as a public avatar or profile cover. " +
  "REJECT (safe=false) if it shows or contains: nudity or sexual / sexually suggestive content; graphic violence, gore or self-harm; " +
  "hate symbols or extremist imagery; illegal drugs; harassment or bullying; profane or hateful text; " +
  "or a minor in any inappropriate context. " +
  "Game art, anime or cartoon characters, memes, pets, landscapes and ordinary photos are fine. " +
  "Answer with JSON only. Use category \"ok\" when safe, otherwise the best matching category.";

function sniffMime(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (
    b.length > 12 &&
    String.fromCharCode(b[0], b[1], b[2], b[3]) === "RIFF" &&
    String.fromCharCode(b[8], b[9], b[10], b[11]) === "WEBP"
  ) return "image/webp";
  return null;
}

type Verdict = { ok: true } | { ok: false; reason: "rejected" | "unavailable" };

async function moderate(b64: string, mime: string, key: string, models: string[]): Promise<Verdict> {
  const payload = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: MODERATION_PROMPT }, { inlineData: { mimeType: mime, data: b64 } }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 1024,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          safe: { type: "BOOLEAN" },
          category: { type: "STRING", enum: ["ok", "sexual", "violence", "hate", "drugs", "harassment", "other"] },
        },
        required: ["safe", "category"],
      },
    },
  });

  let res: Response | null = null;
  outer: for (const m of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: payload,
            signal: AbortSignal.timeout(MODERATION_TIMEOUT_MS),
          },
        );
      } catch (error) {
        // A stalled Gemini request must not keep the upload open until Supabase's 150s idle timeout.
        console.error("moderation request failed", m, error instanceof Error ? error.name : "unknown");
        res = null;
        break; // try the configured fallback model, if any
      }
      if (res.ok) break outer;
      if (RETRYABLE.has(res.status)) {
        if (attempt === 0) await sleep(800);
        continue;
      }
      break;
    }
    if (res && (res.status === 400 || res.status === 403)) break;
  }

  if (!res || !res.ok) {
    console.error("moderation unavailable", res?.status, res ? (await res.text()).slice(0, 300) : "");
    return { ok: false, reason: "unavailable" };
  }

  const data = await res.json();
  // Blocked by Gemini's own safety filters => treat as rejected.
  if (data.promptFeedback?.blockReason) return { ok: false, reason: "rejected" };
  const cand = data.candidates?.[0];
  if (!cand) return { ok: false, reason: "unavailable" };
  if (cand.finishReason && BLOCKED_FINISH.has(cand.finishReason)) return { ok: false, reason: "rejected" };

  const text = (cand.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
  try {
    const v = JSON.parse(text);
    // Fail closed: only an explicit safe=true with category "ok" passes.
    return v.safe === true && v.category === "ok" ? { ok: true } : { ok: false, reason: "rejected" };
  } catch {
    console.error("moderation: unparsable output", text.slice(0, 200));
    return { ok: false, reason: "unavailable" };
  }
}

Deno.serve(withCors(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  // Require a real signed-in user
  const sb = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);

  const parsed = await readJsonBounded(req, 1_500_000);
  if (!parsed.ok) return json({ error: parsed.reason === "too_large" ? "payload too large" : "bad request" }, parsed.reason === "too_large" ? 413 : 400);
  if (!parsed.value || typeof parsed.value !== "object" || Array.isArray(parsed.value)) return json({ error: "bad request" }, 400);
  const body = parsed.value as { action?: string; image?: string; targetUserId?: string };

  const admin = createClient(url, service, { auth: { persistSession: false } });

  // Cloudflare R2 (server-side secrets only). Missing config => uploads fail fast, removals just skip the object delete.
  const env = (k: string) => Deno.env.get(k)?.trim() ?? "";
  const r2: R2Config = {
    accountId: env("R2_ACCOUNT_ID"),
    accessKeyId: env("R2_ACCESS_KEY_ID"),
    secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    bucket: env("R2_BUCKET_NAME"),
  };
  const publicBase = env("R2_PUBLIC_BASE_URL");
  const r2Ready = !!(r2.accountId && r2.accessKeyId && r2.secretAccessKey && r2.bucket && publicBase);
  const r2Delete = async (key: string) => {
    try {
      const res = await r2Fetch(r2, "DELETE", key);
      if (!res.ok) console.error("avatar r2 delete failed", res.status);
    } catch (e) {
      console.error("avatar r2 delete error", e instanceof Error ? e.message : "unknown");
    }
  };

  if (body.action === "admin_remove_cover") {
    const { data: isAdmin, error: adminCheckError } = await sb.rpc("is_admin");
    if (adminCheckError || isAdmin !== true) return json({ error: "forbidden" }, 403);
    if (!body.targetUserId || !/^[0-9a-f-]{36}$/i.test(body.targetUserId)) return json({ error: "bad request" }, 400);
    if (!r2Ready) return json({ error: "ระบบจัดเก็บรูปยังไม่พร้อมใช้งาน" }, 503);
    const { data: target } = await admin.from("profiles").select("cover_url").eq("id", body.targetUserId).maybeSingle();
    if (!target) return json({ error: "ไม่พบโปรไฟล์" }, 404);
    const { error } = await admin.from("profiles").update({ cover_url: null, cover_updated_at: new Date().toISOString() }).eq("id", body.targetUserId);
    if (error) return json({ error: "ถอดภาพปกไม่สำเร็จ" }, 500);
    const key = ownCoverKey(target.cover_url as string | null, body.targetUserId, publicBase);
    if (key) await r2Delete(key);
    return json({ coverUrl: null });
  }

  const { data: prof } = await admin
    .from("profiles")
    .select("avatar_url, avatar_updated_at, cover_url, cover_updated_at")
    .eq("id", user.id)
    .maybeSingle();
  if (!prof) return json({ error: "ไม่พบโปรไฟล์" }, 404);

  // Deletes only the caller's OWN current R2 avatar. Google photos, legacy Supabase Storage URLs and anything
  // under another user's folder give null here and are never deleted.
  async function removeOld() {
    const key = r2Ready ? ownAvatarKey(prof?.avatar_url as string | null | undefined, user!.id, publicBase) : null;
    if (key) await r2Delete(key);
  }

  async function removeOldCover() {
    const key = r2Ready ? ownCoverKey(prof?.cover_url as string | null | undefined, user!.id, publicBase) : null;
    if (key) await r2Delete(key);
  }

  if (body.action === "cover_remove") {
    if (!r2Ready) return json({ error: "ระบบจัดเก็บรูปยังไม่พร้อมใช้งาน" }, 503);
    const { error } = await admin.from("profiles")
      .update({ cover_url: null, cover_updated_at: new Date().toISOString() })
      .eq("id", user.id);
    if (error) return json({ error: "ลบภาพปกไม่สำเร็จ" }, 500);
    await removeOldCover();
    return json({ coverUrl: null });
  }

  if (body.action === "remove") {
    const { error } = await admin
      .from("profiles")
      .update({ avatar_url: null, avatar_updated_at: new Date().toISOString() })
      .eq("id", user.id);
    if (error) return json({ error: "ลบรูปไม่สำเร็จ" }, 500);
    await removeOld();
    return json({ avatarUrl: null });
  }

  const isCover = body.action === "cover_upload";
  if ((!isCover && body.action !== "upload") || typeof body.image !== "string") return json({ error: "bad request" }, 400);

  // Fail before spending moderation quota or the cooldown when storage is not configured.
  if (!r2Ready) {
    console.error("avatar: missing R2_* secrets");
    return json({ error: "ระบบอัปโหลดรูปยังไม่พร้อมใช้งาน" }, 500);
  }

  // Cooldown counts every attempt (not only successes) so rejected uploads can't be used to burn AI quota.
  const lastUpdatedAt = isCover ? prof.cover_updated_at : prof.avatar_updated_at;
  const cooldown = isCover ? 60_000 : COOLDOWN_MS;
  if (lastUpdatedAt && Date.now() - new Date(lastUpdatedAt as string).getTime() < cooldown) {
    return json({ error: "อัปโหลดถี่เกินไป รอสักครู่แล้วลองใหม่" }, 429);
  }

  const b64 = body.image.replace(/^data:[^;]+;base64,/, "");
  const maxBytes = isCover ? 1_000_000 : MAX_BYTES;
  if (b64.length > maxBytes * 1.4) return json({ error: "รูปใหญ่เกินไป" }, 413);
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return json({ error: "รูปไม่ถูกต้อง" }, 400);
  }
  if (bytes.length === 0 || bytes.length > maxBytes) return json({ error: "รูปใหญ่เกินไป" }, 413);
  const mime = sniffMime(bytes);
  if (!mime) return json({ error: "รองรับเฉพาะไฟล์ JPEG, PNG หรือ WebP" }, 415);

  const key = Deno.env.get("GEMINI_API_KEY")?.trim();
  const primaryRaw = Deno.env.get("GEMINI_MODEL");
  if (!key || !primaryRaw) return json({ error: "ระบบตรวจรูปยังไม่พร้อมใช้งาน" }, 500);
  const primary = cleanModel(primaryRaw);
  const fallback = cleanModel(Deno.env.get("GEMINI_FALLBACK_MODEL") ?? "gemini-3.5-flash-lite");
  const models = fallback && fallback !== primary ? [primary, fallback] : [primary];

  if (isCover) {
    const { data: quotaAllowed, error: quotaError } = await admin.rpc("claim_profile_cover_upload", { p_user_id: user.id });
    if (quotaError) {
      console.error("profile cover quota check failed", quotaError.message);
      return json({ error: "ตรวจสอบโควตาอัปโหลดไม่สำเร็จ ลองใหม่ภายหลัง" }, 503);
    }
    if (quotaAllowed !== true) return json({ error: "อัปโหลดภาพปกครบ 10 ครั้งในวันนี้แล้ว ลองใหม่พรุ่งนี้" }, 429);
  }

  await admin.from("profiles").update(isCover ? { cover_updated_at: new Date().toISOString() } : { avatar_updated_at: new Date().toISOString() }).eq("id", user.id);

  const verdict = await moderate(b64, mime, key, models);
  if (!verdict.ok) {
    return verdict.reason === "rejected"
      ? json({ error: "รูปนี้ไม่ผ่านการตรวจสอบ กรุณาเลือกรูปอื่น", code: "rejected" }, 422)
      : json({ error: "ตรวจสอบรูปไม่สำเร็จ ลองใหม่อีกครั้งในสักครู่", code: "unavailable" }, 503);
  }

  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const path = isCover ? coverKey(user.id, Date.now(), ext) : avatarKey(user.id, Date.now(), ext); // server-generated, immutable, caller-owned key
  let put: Response;
  try {
    put = await r2Fetch(r2, "PUT", path, {
      body: bytes,
      headers: {
        "content-type": mime,
        "cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=60",
        "if-none-match": "*", // never overwrite an existing object
      },
    });
  } catch (e) {
    console.error("avatar upload error", e instanceof Error ? e.message : "unknown");
    return json({ error: "อัปโหลดรูปไม่สำเร็จ" }, 500);
  }
  if (!put.ok) {
    console.error("avatar upload failed", put.status);
    return json({ error: "อัปโหลดรูปไม่สำเร็จ" }, 500);
  }

  const imageUrl = isCover ? coverPublicUrl(publicBase, path) : avatarPublicUrl(publicBase, path);
  const { error: dbErr } = await admin.from("profiles")
    .update(isCover ? { cover_url: imageUrl } : { avatar_url: imageUrl })
    .eq("id", user.id);
  if (dbErr) {
    console.error("profile image update failed", dbErr.message);
    await r2Delete(path); // the new object is unreferenced; the previous image is untouched
    return json({ error: "บันทึกรูปไม่สำเร็จ" }, 500);
  }

  if (isCover) {
    await removeOldCover();
    return json({ coverUrl: imageUrl });
  }
  await removeOld();
  return json({ avatarUrl: imageUrl });
}, ["POST"]));
