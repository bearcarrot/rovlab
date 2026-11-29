import { supabase } from "@/lib/supabase";
import { readSupporterFlag } from "@/lib/supporter";
import { copyName } from "@/features/community/format";
import { toReaction, type Reaction } from "@/features/community/reactions";
import { laneHeroIds, type LaneAssign } from "@/features/tierlist/tierData";
import { parseTierData, readAllowDuplicates, readLanes, serializeTierData, type TierData } from "@/features/tierlist/tierData";
import type { Visibility } from "@/services/draftSeries";
import { trackActivity } from "@/services/activity";
import { t } from "@/i18n";

// My Tier Lists (public.user_tier_lists, own rows only via RLS) and Community Tier Lists
// (public.community_tier_lists snapshots, read through the list_community_tier_lists RPC).
// NOTE: the admin-managed official lists (tier_lists / tier_list_entries) are untouched.

export const TIER_NAME_MAX = 40; // same limit as the local editor's name field
export const TIER_DESC_MAX = 500;
export const TIER_PATCH_MAX = 20;

export interface MyTierListSummary {
  id: string;
  name: string;
  description: string;
  patch: string;
  visibility: Visibility;
  heroCount: number;
  updatedAt: string;
}
export interface MyTierList extends MyTierListSummary {
  data: TierData;
  /** "อนุญาตให้ฮีโร่อยู่ได้หลาย Tier": stored with the list (jsonb dup:true). Missing = false. */
  allowDuplicates: boolean;
  /** independent per-lane Tiers (jsonb "lanes"); null = never edited per lane */
  lanes: LaneAssign | null;
}

export interface CommunityTierListSummary {
  id: string;
  ownerId: string;
  authorName: string;
  handle: string | null;
  avatarUrl: string | null;
  verifiedCategory: string | null; // Verified Creator badge for the author (null = not verified)
  verifiedRank: string | null; // Active RoV rank badge
  rankCode: string | null;
  isSupporter?: boolean; // donor badge
  title: string;
  description: string;
  patch: string;
  version: number;
  heroCount: number;
  preview: string[]; // first distinct hero ids in tier order, for card thumbnails
  likes: number;
  dislikes: number;
  myValue: Reaction;
  publishedAt: string;
}

export type CommunitySort = "new" | "popular" | "liked";

function check(error: { message?: string } | null): void {
  if (error) throw new Error(error.message || t("เกิดข้อผิดพลาด"));
}

const COLS = "id, name, description, patch, visibility, updated_at";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toMine = (r: any): MyTierList => {
  const allowDuplicates = readAllowDuplicates(r.data);
  const data = parseTierData(r.data, allowDuplicates);
  const lanes = readLanes(r.data, data);
  return {
    id: r.id,
    name: r.name ?? "",
    description: r.description ?? "",
    patch: r.patch ?? "",
    visibility: r.visibility === "public" ? "public" : "private",
    heroCount: new Set([...data.flatMap((x) => x.heroes), ...laneHeroIds(lanes)]).size, // same as tier_hero_count in the DB
    updatedAt: r.updated_at,
    data,
    allowDuplicates,
    lanes,
  };
};

export async function listMyTierLists(): Promise<MyTierList[]> {
  const { data, error } = await supabase.from("user_tier_lists").select(`${COLS}, data`).order("updated_at", { ascending: false });
  check(error);
  return (data ?? []).map(toMine);
}

export async function getMyTierList(id: string): Promise<MyTierList> {
  const { data, error } = await supabase.from("user_tier_lists").select(`${COLS}, data`).eq("id", id).single();
  check(error);
  return toMine(data);
}

export interface SaveTierListInput {
  userId: string;
  id?: string | null; // update when given, insert otherwise
  name: string;
  description: string;
  patch: string;
  visibility: Visibility;
  data: TierData;
  allowDuplicates?: boolean; // default false (= the stored shape is unchanged from before the setting existed)
  lanes?: LaneAssign | null; // default null (= nothing extra is written)
}

/** Making a list public creates the community snapshot (DB trigger); editing an already public list does not. */
export async function saveTierList(input: SaveTierListInput): Promise<string> {
  const row = {
    name: input.name.trim().slice(0, TIER_NAME_MAX) || t("Tier List ของฉัน"),
    description: input.description.trim() || null,
    patch: input.patch.trim().slice(0, TIER_PATCH_MAX),
    visibility: input.visibility,
    data: serializeTierData(input.data, input.allowDuplicates === true, input.lanes ?? null),
  };
  if (input.id) {
    const { data, error } = await supabase.from("user_tier_lists").update(row).eq("id", input.id).select("id").single();
    check(error);
    return data!.id as string;
  }
  const { data, error } = await supabase.from("user_tier_lists").insert({ ...row, user_id: input.userId }).select("id").single();
  check(error);
  const newId = data!.id as string;
  void trackActivity("tier_list_created", { tier_list_id: newId });
  return newId;
}

/** New private list owned by the user (Duplicate and Load Preset). Original is never touched. Keeps the duplicates setting. */
export async function createTierListCopy(
  userId: string,
  src: { name: string; description: string; patch: string; data: TierData; allowDuplicates?: boolean; lanes?: LaneAssign | null }
): Promise<string> {
  return saveTierList({
    userId,
    name: copyName(src.name, TIER_NAME_MAX),
    description: src.description,
    patch: src.patch,
    visibility: "private",
    data: src.data,
    allowDuplicates: src.allowDuplicates,
    lanes: src.lanes,
  });
}

export async function deleteTierList(id: string): Promise<void> {
  const { error } = await supabase.from("user_tier_lists").delete().eq("id", id);
  check(error);
}

export async function setTierListVisibility(id: string, visibility: Visibility): Promise<void> {
  const { error } = await supabase.from("user_tier_lists").update({ visibility }).eq("id", id);
  check(error);
}

/** Publish (private -> public) or push a new snapshot version of an already public list. */
export async function publishTierList(id: string): Promise<void> {
  const { error } = await supabase.rpc("publish_tier_list", { p_id: id });
  check(error);
  void trackActivity("tier_list_shared", { tier_list_id: id });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toCommunity = (r: any): CommunityTierListSummary => ({
  id: r.id,
  ownerId: r.owner_id,
  authorName: r.author_name ?? "",
  handle: r.handle ?? null,
  avatarUrl: r.avatar_url ?? null,
  verifiedCategory: r.verified_category ?? null,
  verifiedRank: r.verified_rank ?? null,
  rankCode: r.rank_code ?? null,
  isSupporter: readSupporterFlag(r.is_supporter),
  title: r.title,
  description: r.description ?? "",
  patch: r.patch ?? "",
  version: r.version ?? 1,
  heroCount: r.hero_count ?? 0,
  // a hero in several rows would repeat in the thumbnails (and duplicate React keys): show each hero once
  preview: Array.isArray(r.preview) ? [...new Set<string>(r.preview.filter((x: unknown): x is string => typeof x === "string"))] : [],
  likes: r.like_count ?? 0,
  dislikes: r.dislike_count ?? 0,
  myValue: toReaction(r.my_value),
  publishedAt: r.published_at,
});

export async function listCommunityTierLists(args: {
  sort: CommunitySort;
  q: string;
  offset: number;
  limit: number;
}): Promise<CommunityTierListSummary[]> {
  const { data, error } = await supabase.rpc("list_community_tier_lists", {
    p_sort: args.sort,
    p_q: args.q.trim() || null,
    p_limit: args.limit,
    p_offset: args.offset,
  });
  check(error);
  return (data ?? []).map(toCommunity);
}

export async function getCommunityTierList(id: string): Promise<CommunityTierListSummary & { data: TierData; allowDuplicates: boolean; lanes: LaneAssign | null }> {
  const { data, error } = await supabase.rpc("list_community_tier_lists", { p_only_id: id, p_limit: 1 });
  check(error);
  const row = data?.[0];
  if (!row) throw new Error(t("ไม่พบ Tier List นี้ (อาจถูกเอาออกจาก Community แล้ว)"));
  const allowDuplicates = readAllowDuplicates(row.data);
  const parsed = parseTierData(row.data, allowDuplicates);
  return { ...toCommunity(row), data: parsed, allowDuplicates, lanes: readLanes(row.data, parsed) };
}

/** value 0 removes the reaction. One row per (list, user): switching like <-> dislike is an upsert. */
export async function reactToTierList(listId: string, userId: string, value: Reaction): Promise<void> {
  if (value === 0) {
    const { error } = await supabase.from("community_tier_list_reactions").delete().eq("list_id", listId).eq("user_id", userId);
    check(error);
    return;
  }
  const { error } = await supabase
    .from("community_tier_list_reactions")
    .upsert({ list_id: listId, user_id: userId, value }, { onConflict: "list_id,user_id" });
  check(error);
}
