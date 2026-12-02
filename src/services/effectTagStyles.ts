import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { safeHex } from "@/lib/effectTags";
import { cached, clearCache } from "@/lib/ttlCache";

// สีป้ายแท็กสกิลที่แอดมินตั้งไว้ (ตาราง effect_tag_styles: name → hex) เก็บไว้ 6 ชม. (ดู KEY ด้านล่าง)
// ตารางยังไม่มี / โหลดไม่ได้ = คืน {} แล้วป้ายใช้สีเริ่มต้นตามกลุ่ม (ไม่ให้หน้าพัง)
const db: any = supabase; // ตารางนี้ยังไม่อยู่ใน types ที่ generate ไว้

// Kept 6 h in memory and in localStorage (ttlCache "meta:" keys) so a reload or a return visit the same day does not ask again.
// Admins bypass the cache. A failed read is not cached.
const KEY = "meta:effect-tags";
const TTL_MS = 6 * 60 * 60 * 1000;

async function load(): Promise<Record<string, string>> {
  const { data, error } = await db.from("effect_tag_styles").select("name, color");
  if (error || !data) throw new Error(error?.message ?? "effect_tag_styles unavailable");
  const out: Record<string, string> = {};
  for (const r of data as { name: string; color: string }[]) {
    const hex = safeHex(r.color);
    if (r.name && hex) out[r.name] = hex;
  }
  return out;
}

export function getEffectTagColors(): Promise<Record<string, string>> {
  if (!isSupabaseConfigured) return Promise.resolve({});
  return cached(KEY, TTL_MS, load).catch(() => ({}));
}

// แอดมินแก้สีแล้วล้างแคช เพื่อให้หน้าถัดไปโหลดสีใหม่ (เหมือน clearFilterIconsCache)
export function clearEffectTagStylesCache() {
  clearCache(KEY);
}
