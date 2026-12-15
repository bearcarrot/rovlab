import { GUIDES, GUIDE_DETAILS, GUIDE_CATEGORIES } from "@/data/guides.mock";
import type { GuideCategory, GuideDetail, GuideSummary } from "@/types/guide";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { cached, CACHE_TTL_MS } from "@/lib/ttlCache";
import { escapeLike } from "@/lib/escapeLike";
import { getPublicAuthors } from "@/services/publicAuthors";
import { t } from "@/i18n";

// คู่มือดึงจาก Supabase (ตาราง guides + guide_categories) ถ้าตั้งค่า Supabase แล้ว
// ถ้ายังไม่ได้ตั้งค่า (เช่นรัน dev โดยไม่มี .env) จะใช้ข้อมูลตัวอย่างจาก guides.mock แทน
//
// guides.content เก็บเป็นข้อความ (markdown แบบย่อ) แยกย่อหน้าด้วยบรรทัดว่าง
// หน้ารายละเอียดแปลงเป็นหัวข้อ/ลิสต์/ลิงก์ด้วย components/guides/GuideContent
// guides.hero_refs เก็บเป็น uuid ของฮีโร่ จึงแปลงเป็น slug + ชื่อตอนเปิดหน้ารายละเอียด
// ตารางยังไม่มีคอลัมน์ excerpt จึงตัดจากย่อหน้าแรกที่ไม่ใช่หัวข้อของ content ให้
// sort_id (guides และ guide_categories) = ลำดับที่แอดมินตั้ง เล็ก = ก่อน (ต้องรัน migration 20261004_guides_sort_id.sql)
// ผลลัพธ์ที่ดึงจาก DB cache ในหน่วยความจำ (แอดมินข้าม cache เห็นที่แก้ทันที) ดู lib/ttlCache

const SIMULATED_LATENCY = 250;
function delay<T>(v: T): Promise<T> {
  return new Promise((r) => setTimeout(() => r(v), SIMULATED_LATENCY));
}

type DbCategoryRef = { slug: string };
type DbGuideRow = {
  id: string;
  slug: string;
  title: string;
  difficulty: GuideSummary["difficulty"];
  reading_minutes: number | null;
  content?: string | null;
  excerpt?: string | null;
  cover_url?: string | null;
  author_id?: string | null;
  status?: "draft" | "published" | "hidden";
  patch_id?: string | null;
  published_at?: string | null;
  hero_refs: string[] | null;
  item_refs?: string[] | null;
  sort_id: number | null;
  created_at?: string | null;
  guide_categories: DbCategoryRef | DbCategoryRef[] | null;
  patches?: { code: string } | { code: string }[] | null;
};

const LEGACY_GUIDE_COLS = "id, slug, title, difficulty, reading_minutes, content, hero_refs, sort_id, guide_categories(slug)";
const GUIDE_SUMMARY_COLS = "id, slug, title, difficulty, reading_minutes, excerpt, cover_url, author_id, status, published_at, sort_id, created_at, guide_categories(slug), patches(code)";
const GUIDE_DETAIL_COLS = "id, slug, title, difficulty, reading_minutes, content, excerpt, cover_url, author_id, status, patch_id, published_at, hero_refs, item_refs, sort_id, created_at, guide_categories(slug), patches(code)";

function isMissingCommunityGuideSchema(error: { code?: string; message?: string } | null): boolean {
  return !!error && (error.code === "42703" || error.code === "PGRST200" || error.code === "PGRST204" || /column .* does not exist|could not find the .* column/i.test(error.message ?? ""));
}

function toParagraphs(content: string | null): string[] {
  return (content ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

// ถอด markdown ออกให้เหลือข้อความล้วน สำหรับคำโปรยในการ์ด
function stripMarkdown(s: string): string {
  return s
    .replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/(\*\*|\*|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// คำโปรย = ย่อหน้าแรกที่มีข้อความจริง (ข้ามบรรทัดหัวข้อ # ## ###)
function toExcerpt(paragraphs: string[]): string {
  for (const p of paragraphs) {
    const text = p
      .split("\n")
      .filter((l) => !/^\s*#{1,6}\s/.test(l))
      .join(" ")
      .replace(/^[\s>\-*•]+/, "");
    const clean = stripMarkdown(text);
    if (clean) return clean.length > 120 ? `${clean.slice(0, 120).trimEnd()}…` : clean;
  }
  return "";
}

function categorySlugOf(row: DbGuideRow): string {
  const c = row.guide_categories;
  const one = Array.isArray(c) ? c[0] : c;
  return one?.slug ?? "";
}

function toSummary(row: DbGuideRow): GuideSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    categorySlug: categorySlugOf(row),
    difficulty: row.difficulty ?? null,
    readingMinutes: row.reading_minutes ?? Math.max(1, Math.ceil((row.content ?? "").length / 800)),
    excerpt: row.excerpt ?? toExcerpt(toParagraphs(row.content ?? null)),
    sortId: row.sort_id ?? 0,
    source: row.author_id ? "community" : "official",
    authorId: row.author_id ?? null,
    coverUrl: row.cover_url ?? null,
    patchCode: (() => { const p = row.patches; const one = Array.isArray(p) ? p[0] : p; return one?.code ?? null; })(),
    publishedAt: row.published_at ?? null,
  };
}

async function loadGuides(): Promise<GuideSummary[]> {
  // Public cards use only small metadata + excerpt. Never transfer full article content for the list.
  const { data, error } = await supabase
    .from("guides")
    .select(GUIDE_SUMMARY_COLS)
    .eq("status", "published")
    .order("sort_id", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(100);
  if (!error) {
    const summaries = ((data ?? []) as unknown as DbGuideRow[]).map(toSummary);
    const authors = await getPublicAuthors(summaries.flatMap((g) => g.authorId ? [g.authorId] : []));
    const byId = new Map(authors.map((author) => [author.id, author]));
    return summaries.map((g) => ({ ...g, author: g.authorId ? byId.get(g.authorId) ?? null : null }));
  }
  // Preview environments may still point at a database before this branch's migration is applied.
  // Keep Official guides working there; the fallback is temporary and only used for a missing-column schema.
  if (!isMissingCommunityGuideSchema(error)) throw new Error(error.message);
  const legacyBase = supabase.from("guides").select(LEGACY_GUIDE_COLS);
  const statusAvailable = error.code === "PGRST200" || !error.message.toLowerCase().includes("status");
  const legacyQuery = statusAvailable ? legacyBase.eq("status", "published") : legacyBase;
  const legacy = await legacyQuery.order("sort_id", { ascending: true }).order("created_at", { ascending: false }).limit(100);
  if (legacy.error) throw new Error(legacy.error.message);
  return ((legacy.data ?? []) as unknown as DbGuideRow[]).map(toSummary);
}

// เรียง sort_id น้อย → มาก แล้วใหม่สุดก่อน (หน้า Learn เอาไปเรียงต่อด้วยระดับความยากในกลุ่ม sort_id เดียวกัน)
export function getGuides(): Promise<GuideSummary[]> {
  if (!isSupabaseConfigured) return delay(GUIDES);
  // slice(): callers may sort in place; never hand out the cached array itself
  return cached("guides:summary:v1", CACHE_TTL_MS, loadGuides).then((list) => list.slice());
}

// Official (staff-written) guides only: no community rows and no author lookup. Community guides are paged separately.
async function loadOfficialGuides(): Promise<GuideSummary[]> {
  const { data, error } = await supabase
    .from("guides")
    .select(GUIDE_SUMMARY_COLS)
    .eq("status", "published")
    .is("author_id", null)
    .order("sort_id", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(100);
  if (!error) return ((data ?? []) as unknown as DbGuideRow[]).map(toSummary);
  // Before the community-guides migration there is no author_id column and every guide is official.
  if (!isMissingCommunityGuideSchema(error)) throw new Error(error.message);
  return loadGuides();
}

export function getOfficialGuides(): Promise<GuideSummary[]> {
  if (!isSupabaseConfigured) return delay(GUIDES);
  return cached("guides:official:v1", CACHE_TTL_MS, loadOfficialGuides).then((list) => list.slice());
}

async function loadGuideCategories(): Promise<GuideCategory[]> {
  const { data, error } = await supabase
    .from("guide_categories")
    .select("slug, name_th")
    .order("sort_id", { ascending: true })
    .order("name_th", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as { slug: string; name_th: string }[]).map((c) => ({
    slug: c.slug,
    nameTh: c.name_th,
  }));
}

export function getGuideCategories(): Promise<GuideCategory[]> {
  if (!isSupabaseConfigured) return delay(GUIDE_CATEGORIES);
  return cached("guide-categories", CACHE_TTL_MS, loadGuideCategories).then((list) => list.slice());
}

function fallbackGuideDetail(summary: GuideSummary): GuideDetail {
  return {
    ...summary,
    content: [summary.excerpt, t("เนื้อหาฉบับเต็มของคู่มือนี้กำลังอยู่ระหว่างจัดทำ")],
    heroRefs: [],
    isMock: true,
  };
}

async function loadGuideBySlug(slug: string): Promise<GuideDetail | null> {
  const query = await supabase.from("guides").select(GUIDE_DETAIL_COLS).eq("slug", slug).eq("status", "published").maybeSingle();
  let data = query.data as unknown as DbGuideRow | null;
  if (query.error) {
    if (!isMissingCommunityGuideSchema(query.error)) throw new Error(query.error.message);
    const legacyBase = supabase.from("guides").select(LEGACY_GUIDE_COLS).eq("slug", slug);
    const statusAvailable = query.error.code === "PGRST200" || !query.error.message.toLowerCase().includes("status");
    const legacyQuery = statusAvailable ? legacyBase.eq("status", "published") : legacyBase;
    const legacy = await legacyQuery.maybeSingle();
    if (legacy.error) throw new Error(legacy.error.message);
    data = legacy.data as unknown as DbGuideRow | null;
  }
  if (!data) return null;

  const row = data;
  const authorRows = row.author_id ? await getPublicAuthors([row.author_id]) : [];
  const author = authorRows[0] ?? null;
  const paragraphs = toParagraphs(row.content ?? null);

  // hero_refs เป็น uuid → แปลงเป็น slug + ชื่อ (ใช้ลิงก์ไปหน้าฮีโร่)
  const heroIds = row.hero_refs ?? [];
  const heroNames: Record<string, string> = {};
  const heroRefs: string[] = [];
  if (heroIds.length > 0) {
    const { data: heroes } = await supabase.from("heroes").select("id, slug, name").in("id", heroIds);
    const byId = new Map(((heroes ?? []) as unknown as { id: string; slug: string; name: string }[]).map((h) => [h.id, h]));
    for (const id of heroIds) {
      const h = byId.get(id);
      if (!h) continue;
      heroRefs.push(h.slug);
      heroNames[h.slug] = h.name;
    }
  }
  const itemIds = row.item_refs ?? [];
  let itemNames: string[] = [];
  if (itemIds.length > 0) {
    const { data: itemRows } = await supabase.from("items").select("id,name").in("id", itemIds);
    const byId = new Map(((itemRows ?? []) as unknown as { id: string; name: string }[]).map((item) => [item.id, item.name]));
    itemNames = itemIds.map((itemId) => byId.get(itemId)).filter((name): name is string => !!name);
  }
  const patch = row.patches;
  const patchOne = Array.isArray(patch) ? patch[0] : patch;

  return {
    ...toSummary(row),
    author,
    content: paragraphs.length > 0 ? paragraphs : [t("เนื้อหาของคู่มือนี้ยังว่างอยู่")],
    heroRefs,
    heroNames,
    itemRefs: itemIds,
    itemNames,
    patchCode: patchOne?.code ?? null,
    isMock: false,
  };
}

export async function getGuideBySlug(slug: string): Promise<GuideDetail | null> {
  if (!isSupabaseConfigured) {
    const summary = GUIDES.find((g) => g.slug === slug);
    if (!summary) return delay(null);
    return delay(GUIDE_DETAILS[slug] ?? fallbackGuideDetail(summary));
  }
  // not-found (null) is not cached, so a guide an admin publishes later shows up straight away
  const d = await cached(`guide:v2:${slug}`, CACHE_TTL_MS, () => loadGuideBySlug(slug), (v) => v !== null);
  return d ? { ...d } : null;
}


/** Paged Community-only list for the shared Community list hook. Fetches metadata only, never article bodies. */
export async function getCommunityGuidesPage(args: {
  q: string;
  categorySlug: string | null;
  offset: number;
  limit: number;
}): Promise<GuideSummary[]> {
  if (!isSupabaseConfigured) return [];
  // Filtering on an embedded relation only filters parent rows when the embed is !inner.
  const cols = args.categorySlug
    ? GUIDE_SUMMARY_COLS.replace("guide_categories(slug)", "guide_categories!inner(slug)")
    : GUIDE_SUMMARY_COLS;
  let query = supabase.from("guides").select(cols)
    .eq("status", "published").not("author_id", "is", null)
    .order("published_at", { ascending: false })
    .range(args.offset, args.offset + args.limit - 1);
  const term = args.q.trim();
  if (term) query = query.ilike("title", `%${escapeLike(term)}%`);
  if (args.categorySlug) query = query.eq("guide_categories.slug", args.categorySlug);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const summaries = ((data ?? []) as unknown as DbGuideRow[]).map(toSummary);
  const authors = await getPublicAuthors(summaries.flatMap((g) => g.authorId ? [g.authorId] : []));
  const byId = new Map(authors.map((author) => [author.id, author]));
  return summaries.map((g) => ({ ...g, author: g.authorId ? byId.get(g.authorId) ?? null : null }));
}
