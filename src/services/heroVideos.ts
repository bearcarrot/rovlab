import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { cached } from "@/lib/ttlCache";
import { isModSkillVideoTitle } from "@/lib/modSkillVideo";

// วิดีโอแนะนำล่าสุดต่อฮีโร่ — ค้นหา/กรอง/แคชทั้งหมดอยู่ใน Edge Function hero-videos (YouTube API key ไม่อยู่ฝั่ง client)
export interface HeroVideo {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  publishedAt: string; // เวลาเผยแพร่จริงของวิดีโอ (จาก YouTube)
  thumbnail: string;
}

export type HeroVideosResult =
  | { status: "ok"; videos: HeroVideo[]; fetchedAt: string; stale: boolean } // fetchedAt = เวลาที่ระบบเราตรวจกับ YouTube ล่าสุด
  | { status: "not_configured" | "unavailable" };

const CLIENT_TTL_MS = 10 * 60 * 1000;

// Production: ผ่าน Cloudflare Worker (/api/sb?t=hero_videos) ซึ่งเก็บผลไว้ที่ edge 12 ชม. คนดูฮีโร่เดียวกันจึงไม่ปลุก Edge Function ทุกครั้ง
// ไม่ได้ผล (Worker ยังไม่ deploy / error / ไม่ใช่ JSON) → เรียก Edge Function ตรงเหมือนเดิม
async function viaEdgeCache(slug: string): Promise<HeroVideosResult | null> {
  if (!import.meta.env.PROD) return null;
  try {
    const res = await fetch(`/api/sb?t=hero_videos&slug=${encodeURIComponent(slug)}`, { headers: { Accept: "application/json" } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
    const body = (await res.json()) as { status?: unknown } | null;
    return typeof body?.status === "string" ? (body as HeroVideosResult) : null;
  } catch {
    return null;
  }
}

async function load(slug: string): Promise<HeroVideosResult> {
  const cachedAtEdge = await viaEdgeCache(slug);
  if (cachedAtEdge) return cachedAtEdge;
  const { data, error } = await supabase.functions.invoke("hero-videos", { body: { slug } });
  if (error) {
    // functions.invoke ซ่อนข้อความจริงไว้ใน error.context (Response) — เหมือน services/ai.ts
    const res = (error as { context?: unknown }).context;
    if (res instanceof Response) {
      const body = await res.json().catch(() => null);
      if (body?.error) throw new Error(String(body.error));
    }
    throw error;
  }
  return data as HeroVideosResult;
}

// #539: คลิป "Mod Skill / สกิลมอด" ไม่แสดงใน Hero Detail — กรองตาม title ที่นี่อีกชั้น (กติกาเดียวกับ Edge Function)
// เพื่อให้มีผลทันทีกับแถวแคชเดิมที่เก็บไว้ก่อน deploy; วิดีโออื่นผ่านตามเดิม
export function withoutModSkillVideos(r: HeroVideosResult): HeroVideosResult {
  if (r.status !== "ok") return r;
  const videos = r.videos.filter((v) => !isModSkillVideoTitle(v.title));
  return videos.length === r.videos.length ? r : { ...r, videos };
}

// แคชฝั่ง client เฉพาะผลที่ได้วิดีโอจริง (not_configured/unavailable ลองใหม่ได้เรื่อยๆ ไม่ติดแคช)
export function getHeroVideos(slug: string): Promise<HeroVideosResult> {
  if (!isSupabaseConfigured) return Promise.resolve({ status: "not_configured" });
  return cached(`videos:${slug}`, CLIENT_TTL_MS, () => load(slug).then(withoutModSkillVideos), (v) => v.status === "ok");
}
