import { supabase } from "@/lib/supabase";

export interface PublicProfileTierList {
  id: string;
  title: string;
  description: string;
  patch: string;
  version: number;
  publishedAt: string;
}

export interface PublicProfileCombo {
  id: string;
  name: string;
  note: string;
  heroCount: number;
  publishedAt: string | null;
}

export interface PublicProfileGuide {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  publishedAt: string | null;
}

// Only published, visible snapshots are queried. The underlying table RLS remains the final access gate.
export async function listPublicProfileTierLists(ownerId: string): Promise<PublicProfileTierList[]> {
  const { data, error } = await supabase
    .from("community_tier_lists")
    .select("id, title, description, patch, version, published_at")
    .eq("owner_id", ownerId)
    .eq("hidden", false)
    .order("published_at", { ascending: false })
    .limit(3);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    patch: row.patch ?? "",
    version: row.version ?? 1,
    publishedAt: row.published_at,
  }));
}

// Exclude private, hidden and team-curated Combo rows; no private owner data is requested.
export async function listPublicProfileCombos(ownerId: string): Promise<PublicProfileCombo[]> {
  const { data, error } = await supabase
    .from("user_combos")
    .select("id, name, note, hero_ids, published_at")
    .eq("owner_id", ownerId)
    .eq("is_public", true)
    .eq("hidden", false)
    .eq("is_featured", false)
    .order("published_at", { ascending: false })
    .limit(3);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    note: row.note ?? "",
    heroCount: row.hero_ids?.length ?? 0,
    publishedAt: row.published_at,
  }));
}

// Community Guides already have a public-only status policy; filter explicitly as defense in depth.
export async function listPublicProfileGuides(ownerId: string): Promise<PublicProfileGuide[]> {
  const { data, error } = await supabase
    .from("guides")
    .select("id, slug, title, excerpt, cover_url, published_at")
    .eq("author_id", ownerId)
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(3);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt ?? "",
    coverUrl: row.cover_url ?? null,
    publishedAt: row.published_at,
  }));
}


// Lightweight public-only snapshots for the public profile. RLS remains the final access gate.
export interface PublicProfileDraft {
  id: string;
  title: string;
  description: string;
  format: string;
  globalBanPick: boolean;
  version: number;
  publishedAt: string;
}

export interface PublicProfileBuild {
  id: string;
  name: string;
  note: string;
  publishedAt: string | null;
  heroName: string;
  heroIcon: string;
  heroSlug: string;
}

export async function listPublicProfileDrafts(ownerId: string): Promise<PublicProfileDraft[]> {
  const { data, error } = await supabase
    .from("community_drafts")
    .select("id, title, description, format, global_ban_pick, version, published_at")
    .eq("owner_id", ownerId)
    .eq("hidden", false)
    .order("published_at", { ascending: false })
    .limit(3);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    format: row.format,
    globalBanPick: row.global_ban_pick,
    version: row.version,
    publishedAt: row.published_at,
  }));
}

export async function listPublicProfileBuilds(ownerId: string): Promise<PublicProfileBuild[]> {
  // user_builds has public/hidden visibility flags; select only the compact card fields.
  const db: any = supabase;
  const { data, error } = await db
    .from("user_builds")
    .select("id, name, note, published_at, heroes(name_th, icon_url, slug)")
    .eq("owner_id", ownerId)
    .eq("is_public", true)
    .eq("hidden", false)
    .order("published_at", { ascending: false })
    .limit(3);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: any) => ({
    id: row.id,
    name: row.name ?? "",
    note: row.note ?? "",
    publishedAt: row.published_at ?? null,
    heroName: row.heroes?.name_th ?? "",
    heroIcon: row.heroes?.icon_url ?? "",
    heroSlug: row.heroes?.slug ?? "",
  }));
}
