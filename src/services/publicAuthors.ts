import { supabase } from "@/lib/supabase";
import { readSupporterFlag } from "@/lib/supporter";

export interface PublicAuthor {
  id: string;
  handle: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  verifiedCategory: string | null;
  verifiedRank: string | null;
  rankCode: string | null;
  isSupporter?: boolean; // donor badge
}

/** Fetch public creator metadata in one batch (never one profile request per card). */
export async function getPublicAuthors(ids: string[]): Promise<PublicAuthor[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))].slice(0, 100);
  if (uniqueIds.length === 0) return [];
  const { data, error } = await supabase.rpc("get_public_authors", { p_ids: uniqueIds });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    handle: typeof row.handle === "string" ? row.handle : null,
    displayName: typeof row.display_name === "string" ? row.display_name : null,
    avatarUrl: typeof row.avatar_url === "string" ? row.avatar_url : null,
    verifiedCategory: typeof row.verified_category === "string" ? row.verified_category : null,
    verifiedRank: typeof row.verified_rank === "string" ? row.verified_rank : null,
    rankCode: typeof row.rank_code === "string" ? row.rank_code : null,
    isSupporter: readSupporterFlag(row.is_supporter),
  }));
}
