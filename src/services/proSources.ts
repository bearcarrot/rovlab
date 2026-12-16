import { cached, clearCache } from "@/lib/ttlCache";
import { bumpProSourcesVersion } from "@/lib/proSourcesStore";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

export interface ProSource {
  sourceKey: string;
  displayName: string;
  liquipediaPage: string;
  updatedAt?: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;

export function getProSources(): Promise<ProSource[]> {
  if (!isSupabaseConfigured) return Promise.resolve([]);
  return cached("pro-sources", CACHE_TTL_MS, async () => {
    const { data, error } = await supabase
      .from("pro_sources")
      .select("source_key, display_name, liquipedia_page, updated_at")
      // ใหม่สุดก่อน: ตัวแรก = รายการแข่งขันล่าสุดที่ใช้เป็นค่าเริ่มต้นของสถิติ Pro
      .order("created_at", { ascending: false })
      .order("display_name", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      sourceKey: row.source_key as string,
      displayName: row.display_name as string,
      liquipediaPage: row.liquipedia_page as string,
      updatedAt: row.updated_at as string,
    }));
  });
}

export function refreshProSources() {
  clearCache("pro-sources");
  bumpProSourcesVersion();
  return getProSources();
}
