import { supabase } from "@/lib/supabase";
import { queueEdgePurge } from "@/services/edgeCache";
import { t } from "@/i18n";

export interface RankAsset {
  rankCode: string;
  name: string;
  aliases: string[];
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
}

let rankAssetsCache: { expiresAt: number; rows: RankAsset[] } | null = null;
let rankAssetsRequest: Promise<RankAsset[]> | null = null;
const rankAssetByCode = new Map<string, RankAsset>();

export function getCachedRankAsset(rankCode: string): RankAsset | null {
  return rankAssetByCode.get(rankCode) ?? null;
}

function mapRankAsset(row: any): RankAsset {
  return {
    rankCode: row.rank_code,
    name: row.name,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    imageUrl: row.image_url ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    isActive: row.is_active === true,
  };
}

export async function listRankAssets(options: { includeInactive?: boolean; refresh?: boolean } = {}): Promise<RankAsset[]> {
  if (!options.refresh && rankAssetsCache && rankAssetsCache.expiresAt > Date.now()) {
    return rankAssetsCache.rows;
  }
  if (!options.refresh && rankAssetsRequest) return rankAssetsRequest;

  const request = (async () => {
    const query = supabase.from("rank_assets").select("rank_code,name,aliases,image_url,sort_order,is_active");
    // Rank metadata is public; inactive ranks remain readable for existing verified profiles.
    const { data, error } = await query.order("sort_order").order("name");
    if (error) throw new Error(error.message || t("โหลดรายการแรงค์ไม่สำเร็จ"));
    const rows = (data ?? []).map(mapRankAsset);
    rankAssetByCode.clear();
    for (const row of rows) rankAssetByCode.set(row.rankCode, row);
    rankAssetsCache = { rows, expiresAt: Date.now() + 60_000 };
    return rows;
  })();

  rankAssetsRequest = request;
  try {
    return await request;
  } finally {
    rankAssetsRequest = null;
  }
}

export function invalidateRankAssetsCache() {
  rankAssetsCache = null;
  rankAssetsRequest = null;
  rankAssetByCode.clear();
}

export async function saveRankAsset(input: {
  rankCode: string;
  name: string;
  aliases: string[];
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
}, originalCode?: string): Promise<void> {
  const rankCode = input.rankCode.trim().toLowerCase();
  if (originalCode && originalCode !== rankCode) throw new Error(t("ไม่สามารถเปลี่ยนรหัสแรงค์ที่สร้างแล้วได้"));
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(rankCode)) {
    throw new Error(t("รหัสแรงค์ต้องขึ้นต้นด้วย a-z และใช้ได้เฉพาะ a-z, 0-9, _ (2–64 ตัว)"));
  }
  if (!input.name.trim()) throw new Error(t("กรุณากรอกชื่อแรงค์"));
  if (input.imageUrl && !/^https:\/\//i.test(input.imageUrl.trim())) throw new Error(t("URL รูปภาพต้องเป็น HTTPS"));

  const payload = {
    rank_code: rankCode,
    name: input.name.trim(),
    aliases: input.aliases.map((x) => x.trim()).filter(Boolean).slice(0, 20),
    image_url: input.imageUrl?.trim() || null,
    sort_order: Math.max(0, Math.trunc(input.sortOrder)),
    is_active: input.isActive,
    updated_at: new Date().toISOString(),
  };

  const { error } = originalCode && originalCode !== rankCode
    ? await supabase.from("rank_assets").update(payload).eq("rank_code", originalCode)
    : await supabase.from("rank_assets").upsert(payload, { onConflict: "rank_code" });
  if (error) throw new Error(error.message || t("บันทึกแรงค์ไม่สำเร็จ"));
  queueEdgePurge(["rank_assets"]); // visitors read rank icons through the edge cache
}

export async function deleteRankAsset(rankCode: string): Promise<void> {
  const { error } = await supabase.from("rank_assets").delete().eq("rank_code", rankCode);
  if (error) {
    if (error.code === "23503") throw new Error(t("แรงค์นี้ถูกใช้งานอยู่ จึงลบไม่ได้ กรุณาปิดการใช้งานแทน"));
    throw new Error(error.message || t("ลบแรงค์ไม่สำเร็จ"));
  }
  queueEdgePurge(["rank_assets"]);
  invalidateRankAssetsCache();
}


/** Ranks below the configured high-rank threshold are self-selectable. */
export function requiresRankVerification(asset: RankAsset): boolean {
  return asset.sortOrder >= 10;
}

export async function getMyRankCode(): Promise<string | null> {
  const { data, error } = await supabase.from("profiles").select("rank_code").single();
  if (error) throw new Error(error.message || t("โหลดแรงค์ของฉันไม่สำเร็จ"));
  return (data?.rank_code as string | null) ?? null;
}

export async function setMyRankCode(rankCode: string | null): Promise<void> {
  const { error } = await supabase.rpc("set_my_rank", { p_rank: rankCode });
  if (error) throw new Error(error.message || t("ตั้งแรงค์ไม่สำเร็จ"));
}
