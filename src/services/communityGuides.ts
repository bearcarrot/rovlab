import { supabase } from "@/lib/supabase";
import { cached, CACHE_TTL_MS } from "@/lib/ttlCache";
import { t } from "@/i18n";

export type CommunityGuideStatus = "draft" | "published" | "hidden";

export interface CommunityGuideRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  status: CommunityGuideStatus;
  updated_at: string | null;
  published_at: string | null;
}

export interface CommunityGuideEditRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  category_id: string | null;
  difficulty: "easy" | "medium" | "hard" | null;
  patch_id: string | null;
  cover_url: string | null;
  hero_refs: string[] | null;
  item_refs: string[] | null;
  status: CommunityGuideStatus;
  published_at: string | null;
}

export interface CommunityGuideInput {
  id?: string;
  slug?: string;
  title: string;
  excerpt: string;
  content: string;
  categoryId: string | null;
  difficulty: "easy" | "medium" | "hard" | null;
  patchId: string | null;
  coverUrl?: string | null;
  heroRefs: string[];
  itemRefs: string[];
  status: "draft" | "published";
  publishedAt?: string | null;
}

const MAX_CONTENT_LENGTH = 20_000;

export interface GuideEditorOptions {
  categories: { id: string; slug: string; name_th: string }[];
  patches: { id: string; code: string }[];
  heroes: { id: string; name: string }[];
  items: { id: string; name: string }[];
}

async function loadGuideEditorOptions(): Promise<GuideEditorOptions> {
  const [categories, patches, heroes, items] = await Promise.all([
    supabase.from("guide_categories").select("id,slug,name_th").order("sort_id", { ascending: true }),
    supabase.from("patches").select("id,code").order("released_at", { ascending: false }).limit(1),
    supabase.from("heroes").select("id,name").order("name", { ascending: true }).limit(160),
    supabase.from("items").select("id,name").order("name", { ascending: true }).limit(160),
  ]);
  const failed = [categories.error, patches.error, heroes.error, items.error].find(Boolean);
  if (failed) throw new Error(failed.message);
  return {
    categories: (categories.data ?? []) as GuideEditorOptions["categories"],
    patches: (patches.data ?? []) as GuideEditorOptions["patches"],
    heroes: (heroes.data ?? []) as GuideEditorOptions["heroes"],
    items: (items.data ?? []) as GuideEditorOptions["items"],
  };
}

// These are public reference labels, not user data. Cache them across editor visits to avoid repeated catalog reads.
export function getCommunityGuideEditorOptions(): Promise<GuideEditorOptions> {
  return cached("guide-editor-options:v2", CACHE_TTL_MS, loadGuideEditorOptions);
}

export async function getMyGuides(userId: string): Promise<CommunityGuideRow[]> {
  const { data, error } = await supabase
    .from("guides")
    .select("id, slug, title, excerpt, status, updated_at, published_at")
    .eq("author_id", userId)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  return (data ?? []) as CommunityGuideRow[];
}

export async function getCommunityGuideForEdit(id: string, userId: string): Promise<CommunityGuideEditRow | null> {
  const { data, error } = await supabase
    .from("guides")
    .select("id, slug, title, excerpt, content, category_id, difficulty, patch_id, cover_url, hero_refs, item_refs, status, published_at")
    .eq("id", id)
    .eq("author_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as CommunityGuideEditRow | null) ?? null;
}

function makeSlug(title: string): string {
  const base = title
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return `${base || "guide"}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function saveCommunityGuide(input: CommunityGuideInput, userId: string): Promise<{ id: string; slug: string }> {
  const title = input.title.trim();
  const excerpt = input.excerpt.trim();
  const content = input.content.trim();
  if (title.length < 4 || title.length > 100) throw new Error(t("ชื่อคู่มือต้องยาว 4–100 ตัวอักษร"));
  if (excerpt.length > 240) throw new Error(t("คำโปรยต้องไม่เกิน 240 ตัวอักษร"));
  if (!content) throw new Error(t("กรุณาเพิ่มเนื้อหาคู่มือ"));
  if (content.length > MAX_CONTENT_LENGTH) throw new Error(t("เนื้อหายาวเกิน 20,000 ตัวอักษร"));
  let coverUrl: string | null = input.coverUrl?.trim() || null;
  if (coverUrl) {
    let url: URL;
    try { url = new URL(coverUrl); } catch { throw new Error(t("URL รูปปกไม่ถูกต้อง")); }
    if (url.origin !== "https://assets.rovlab.app" || url.username || url.password) {
      throw new Error(t("รูปปกต้องเป็น HTTPS จาก assets.rovlab.app เท่านั้น"));
    }
    coverUrl = url.toString();
  }

  const now = new Date().toISOString();
  const payload = {
    author_id: userId,
    slug: input.slug || makeSlug(title),
    title,
    excerpt,
    content,
    category_id: input.categoryId,
    difficulty: input.difficulty,
    patch_id: input.patchId,
    cover_url: coverUrl,
    hero_refs: Array.from(new Set(input.heroRefs)),
    item_refs: Array.from(new Set(input.itemRefs)),
    reading_minutes: Math.max(1, Math.ceil(content.length / 800)),
    status: input.status,
    published_at: input.status === "published" ? (input.publishedAt ?? now) : null,
    updated_at: now,
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("guides")
      .update(payload)
      .eq("id", input.id)
      .eq("author_id", userId)
      .select("id, slug")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(t("บันทึกไม่สำเร็จ อาจถูกซ่อนโดยทีมงานหรือไม่มีสิทธิ์แก้ไข"));
    return data;
  }

  const { data, error } = await supabase
    .from("guides")
    .insert(payload)
    .select("id, slug")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteMyGuide(id: string, userId: string): Promise<void> {
  const { data, error } = await supabase
    .from("guides")
    .delete()
    .eq("id", id)
    .eq("author_id", userId)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(t("ลบไม่สำเร็จ ไม่พบคู่มือหรือไม่มีสิทธิ์"));
}
