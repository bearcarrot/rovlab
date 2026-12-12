import { supabase } from "@/lib/supabase";
import { readSupporterFlag } from "@/lib/supporter";
import { cached, clearCache, CACHE_TTL_MS } from "@/lib/ttlCache";
import { toReaction, type Reaction } from "@/features/community/reactions";
import { getAdminReactionStats } from "@/services/adminModeration";
import { getPublicAuthors, type PublicAuthor } from "@/services/publicAuthors";
import { applyPublicAuthors, chunkOwnerIds } from "@/services/comboAuthors";
import { t } from "@/i18n";

// Combo = ฮีโร่ 2–5 ตัวที่เล่นคู่กันแล้วเสริมกัน (ตาราง user_combos)
// แนะนำ = is_featured (ทีมงานคัด) · ของฉัน = owner_id ตัวเอง · Community = เผยแพร่แล้วและไม่ถูกซ่อน
// สิทธิ์บังคับที่ RLS + trigger ใน DB (ดู supabase/migrations/20261022_user_combos.sql)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db: any = supabase;

export const MIN_HEROES = 2;
export const MAX_HEROES = 5;

export interface Combo {
  id: string;
  ownerId: string | null; // null = ทีมงานคัดมาเอง
  name: string;
  note: string;
  heroIds: string[]; // เรียงตามที่ผู้สร้างเลือก
  isPublic: boolean;
  hidden: boolean;
  isFeatured: boolean;
  publishedAt: string | null;
  updatedAt: string;
  author: string | null;
  authorId: string | null;
  authorHandle: string | null;
  authorAvatarUrl: string | null;
  authorVerifiedCategory: string | null;
  authorVerifiedRank: string | null;
  authorRankCode: string | null;
  authorIsSupporter?: boolean; // donor badge
  likes: number;
  dislikes: number;
  myValue: Reaction;
}

const COLS = "id, owner_id, name, note, hero_ids, is_public, hidden, is_featured, published_at, updated_at";
// ตรงกับเพดาน 100 id ต่อครั้งของ RPC get_user_combo_meta
const LIMIT = 100;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function map(r: any): Combo {
  return {
    id: r.id,
    ownerId: r.owner_id ?? null,
    name: r.name,
    note: r.note ?? "",
    heroIds: r.hero_ids ?? [],
    isPublic: r.is_public,
    hidden: r.hidden,
    isFeatured: r.is_featured ?? false,
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
    author: null,
    authorId: null,
    authorHandle: null,
    authorAvatarUrl: null,
    authorVerifiedCategory: null,
    authorIsSupporter: false,
    authorVerifiedRank: null,
    authorRankCode: null,
    likes: 0,
    dislikes: 0,
    myValue: 0,
  };
}

// จำนวนถูกใจ/ไม่ถูกใจ + ค่าที่ผู้ใช้กดไว้ + ชื่อผู้สร้าง — ถ้า RPC พลาดให้แสดง Combo ต่อได้ (นับเป็น 0)
async function withMeta(list: Combo[]): Promise<Combo[]> {
  if (list.length === 0) return list;
  const { data, error } = await db.rpc("get_user_combo_meta", { p_ids: list.map((c) => c.id) });
  if (error) return list;
  const byId = new Map<string, Partial<Combo>>(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ((data ?? []) as any[]).map((m) => [
      m.combo_id,
      {
        likes: m.like_count ?? 0,
        dislikes: m.dislike_count ?? 0,
        myValue: toReaction(m.my_value),
        author: m.author_name ?? null,
        authorId: m.author_id ?? null,
        authorHandle: m.author_handle ?? null,
        authorAvatarUrl: m.author_avatar_url ?? null,
        authorVerifiedCategory: m.author_verified_category ?? null,
        authorVerifiedRank: m.author_verified_rank ?? null,
        authorRankCode: m.author_rank_code ?? null,
        authorIsSupporter: readSupporterFlag(m.author_is_supporter),
      },
    ])
  );
  return list.map((c) => ({ ...c, ...(byId.get(c.id) ?? {}) }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function list(filter: (q: any) => any): Promise<Combo[]> {
  const { data, error } = await filter(db.from("user_combos").select(COLS)).limit(LIMIT);
  if (error) throw new Error(error.message);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return withMeta((data ?? []).map((r: any) => map(r)));
}

export const listFeaturedCombos = () =>
  cached("combos:featured:all", CACHE_TTL_MS, () =>
    list((q) => q.eq("is_featured", true).eq("hidden", false).order("name")),
  );

// Combo แนะนำที่มีฮีโร่ตัวนี้อยู่ด้วย (ใช้ในหน้ารายละเอียดฮีโร่ — index GIN บน hero_ids)
export const listFeaturedCombosForHero = (heroId: string) =>
  cached(`combos:featured:hero:${heroId}`, CACHE_TTL_MS, () =>
    list((q) => q.eq("is_featured", true).eq("hidden", false).contains("hero_ids", [heroId]).order("name")),
  );

export const listCommunityCombos = () =>
  list((q) => q.eq("is_public", true).eq("hidden", false).eq("is_featured", false).order("published_at", { ascending: false }));

export const listMyCombos = (userId: string) => list((q) => q.eq("owner_id", userId).order("updated_at", { ascending: false }));

// ผู้สร้างของรายการในหน้าแอดมิน: get_public_authors ข้ามตัวกรองการมองเห็นเมื่อเป็น is_admin() จึงได้ผู้สร้างของ Combo ส่วนตัว/ซ่อนด้วย
// (get_user_combo_meta คืนเฉพาะที่ผู้ใช้ทั่วไปเห็น จึงใช้กับหน้านี้ไม่ได้) ยิงเป็นชุดละ ≤ 100 id (รายการ ≤ 200 → ไม่เกิน 2 ครั้ง) ไม่ใช่ครั้งละ Combo
// ถ้าเรียกไม่สำเร็จให้แสดงรายการต่อโดยไม่มีชื่อผู้สร้าง (เหมือนตัวเลขถูกใจ/ไม่ถูกใจ)
async function getAdminComboAuthors(combos: Combo[]): Promise<PublicAuthor[]> {
  const batches = chunkOwnerIds(combos.map((c) => c.ownerId));
  if (batches.length === 0) return [];
  try {
    return (await Promise.all(batches.map((ids) => getPublicAuthors(ids)))).flat();
  } catch {
    return [];
  }
}

// แอดมิน: ทุก Combo รวมที่ซ่อน/ส่วนตัว (RLS ให้แอดมินอ่านได้หมด)
// จำนวนถูกใจ/ไม่ถูกใจดึงผ่าน RPC admin_content_reaction_stats (get_user_combo_meta คืนเฉพาะที่ผู้ใช้ทั่วไปเห็น) — ถ้าเรียกไม่สำเร็จจะนับเป็น 0
export async function listAllCombos(): Promise<Combo[]> {
  const { data, error } = await db.from("user_combos").select(COLS).order("updated_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const combos: Combo[] = (data ?? []).map((r: any) => map(r));
  const [stats, authors] = await Promise.all([
    getAdminReactionStats("combo", combos.map((c) => c.id)),
    getAdminComboAuthors(combos),
  ]);
  const withStats = combos.map((c) => ({ ...c, likes: stats.get(c.id)?.likes ?? 0, dislikes: stats.get(c.id)?.dislikes ?? 0 }));
  return applyPublicAuthors(withStats, authors);
}

export interface SaveComboArgs {
  id: string | null;
  ownerId: string;
  name: string;
  note: string;
  heroIds: string[];
  isPublic: boolean;
  /** แอดมินสร้างใหม่เป็น Combo แนะนำ (trigger ใน DB จะล้างค่านี้ถ้าไม่ใช่แอดมิน) */
  featured?: boolean;
}

export async function saveCombo(a: SaveComboArgs): Promise<void> {
  const row = { name: a.name, note: a.note.trim() === "" ? null : a.note, hero_ids: a.heroIds, is_public: a.isPublic };
  const { error } = a.id
    ? await db.from("user_combos").update(row).eq("id", a.id)
    : await db.from("user_combos").insert({ ...row, owner_id: a.ownerId, ...(a.featured ? { is_featured: true } : {}) });
  if (error) throw error;
  clearCache("combos:featured:");
}

export async function setComboPublic(id: string, isPublic: boolean) {
  const { error } = await db.from("user_combos").update({ is_public: isPublic }).eq("id", id);
  if (error) throw error;
  clearCache("combos:featured:hero:");
}

// แอดมินเท่านั้นที่เปลี่ยนได้ (trigger ใน DB บังคับ): แนะนำ / ซ่อน
export async function setComboFlags(id: string, patch: { is_featured?: boolean; hidden?: boolean }) {
  const { error } = await db.from("user_combos").update(patch).eq("id", id);
  if (error) throw error;
  clearCache("combos:featured:hero:");
}

export async function deleteCombo(id: string) {
  const { error } = await db.from("user_combos").delete().eq("id", id);
  if (error) throw error;
  clearCache("combos:featured:hero:");
}

/** value 0 = ยกเลิกที่กดไว้ หนึ่งแถวต่อ (Combo, ผู้ใช้) เหมือน reactToBuild */
export async function reactToCombo(comboId: string, userId: string, value: Reaction): Promise<void> {
  if (value === 0) {
    const { error } = await db.from("user_combo_reactions").delete().eq("combo_id", comboId).eq("user_id", userId);
    if (error) throw error;
    return;
  }
  const { error } = await db.from("user_combo_reactions").upsert({ combo_id: comboId, user_id: userId, value }, { onConflict: "combo_id,user_id" });
  if (error) throw error;
}

const KNOWN = new Set(["PROFANITY_BLOCKED", "ACCOUNT_SUSPENDED", "INVALID_HEROES", "INVALID_LANES", "COMBO_LIMIT", "FORBIDDEN", "DUPLICATE_COMBO"]);

export function comboError(e: unknown, fallback = t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง")): string {
  const err = e as { message?: string; details?: string; code?: string } | null;
  if (err?.details && KNOWN.has(err.details) && err.message) return err.message;
  if (err?.code === "42501") return t("ต้องเข้าสู่ระบบก่อน");
  if (err?.code === "23514") return t("ข้อมูล Combo ไม่ถูกต้อง (เลือกฮีโร่ 2–5 ตัว ห้ามซ้ำ)");
  return fallback;
}
