import { supabase } from "@/lib/supabase";
import { getPublicAuthors, type PublicAuthor } from "@/services/publicAuthors";
import { t } from "@/i18n";

// แอดมินดูแล Community Draft / Community Tier List: ซ่อน · เลิกซ่อน · ลบถาวร (บันทึกลง admin_audit_log)
// ทุกการเรียกผ่าน RPC แบบ SECURITY DEFINER ที่ตรวจ is_admin() ที่ฝั่ง DB (ดู supabase/migrations/20261028_admin_community_moderation.sql)
// Item Build และ Combo ใช้บริการเดิม (userBuilds.ts / combos.ts) ซึ่งบังคับสิทธิ์ที่ RLS + trigger อยู่แล้ว

// รองรับ RPC ใหม่โดยไม่ผูกกับ generated types (แบบเดียวกับ adminUsers.ts)
type RpcResult = { data: unknown; error: { message: string } | null };
const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => PromiseLike<RpcResult> }).rpc(fn, args);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db: any = supabase;

export type ModerationKind = "draft" | "tier_list";

/** newest = ล่าสุด · dislikes = ไม่ถูกใจมากสุด · ratio = สัดส่วนไม่ถูกใจสูงสุด (เฉพาะรายการที่มีโหวต ≥ 3) — Draft/Tier List เรียงที่ฝั่ง DB, Item Build/Combo เรียงฝั่งหน้า (ดู sortByReactions) */
export type ModerationSort = "newest" | "dislikes" | "ratio";
export const RATIO_MIN_VOTES = 3;

export interface ModerationItem {
  id: string;
  ownerId: string;
  authorName: string | null;
  handle: string | null;
  author: PublicAuthor | null;
  title: string;
  /** Draft: format (single/bo3/...) · Tier List: patch */
  detail: string | null;
  /** Tier List only */
  heroCount: number | null;
  version: number;
  hidden: boolean;
  likes: number;
  dislikes: number;
  publishedAt: string;
}

export interface ModerationBuild {
  id: string;
  ownerId: string;
  name: string;
  author: PublicAuthor | null;
  heroName: string;
  hidden: boolean;
  publishedAt: string | null;
  likes: number;
  dislikes: number;
}

export const MODERATION_LIMIT = 100;

/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export async function listCommunityContent(kind: ModerationKind, q: string, sort: ModerationSort = "newest"): Promise<ModerationItem[]> {
  const { data, error } = await rpc("admin_list_community_content", {
    p_kind: kind,
    p_q: q.trim() || null,
    p_limit: MODERATION_LIMIT,
    p_offset: 0,
    p_sort: sort,
  });
  if (error) throw new Error(error.message || t("โหลดรายการไม่สำเร็จ"));
  const rows = ((data ?? []) as any[]).map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    authorName: r.author_name ?? null,
    handle: r.handle ?? null,
    author: null as PublicAuthor | null,
    title: r.title ?? "",
    detail: r.detail ?? null,
    heroCount: r.hero_count == null ? null : num(r.hero_count),
    version: num(r.version) || 1,
    hidden: r.hidden === true,
    likes: num(r.like_count),
    dislikes: num(r.dislike_count),
    publishedAt: r.published_at,
  }));
  const authors = await getPublicAuthors(rows.map((row) => row.ownerId));
  const byId = new Map(authors.map((author) => [author.id, author]));
  return rows.map((row) => ({ ...row, author: byId.get(row.ownerId) ?? null }));
}

export async function setCommunityHidden(kind: ModerationKind, id: string, hidden: boolean): Promise<void> {
  const { error } = await rpc("admin_set_community_hidden", { p_kind: kind, p_id: id, p_hidden: hidden });
  if (error) throw new Error(error.message || t("ทำรายการไม่สำเร็จ"));
}

// ลบถาวร: ลบสแนปชอตใน Community (พร้อมคะแนนถูกใจ/ไม่ถูกใจ) และตั้งต้นฉบับของเจ้าของกลับเป็นส่วนตัว — ต้นฉบับไม่ถูกลบ
export async function deleteCommunityContent(kind: ModerationKind, id: string): Promise<void> {
  const { error } = await rpc("admin_delete_community_content", { p_kind: kind, p_id: id });
  if (error) throw new Error(error.message || t("ลบไม่สำเร็จ ลองใหม่อีกครั้ง"));
}

export interface ReactionStat {
  likes: number;
  dislikes: number;
}

// ถูกใจ/ไม่ถูกใจของ Item Build / Combo สำหรับแอดมิน (รวมรายการที่ซ่อน) ผ่าน RPC admin_content_reaction_stats (ตรวจ is_admin() ที่ DB)
// RPC รับ ≤ 200 id; ถ้าเรียกไม่สำเร็จ (เช่น migration ยังไม่ถูก apply) คืน Map ว่าง — หน้ายังแสดงรายการได้ แต่ไม่มีตัวเลข
export async function getAdminReactionStats(kind: "build" | "combo", ids: string[]): Promise<Map<string, ReactionStat>> {
  const out = new Map<string, ReactionStat>();
  if (ids.length === 0) return out;
  const { data, error } = await rpc("admin_content_reaction_stats", { p_kind: kind, p_ids: ids.slice(0, 200) });
  if (error) return out;
  for (const r of (data ?? []) as any[]) out.set(r.id, { likes: num(r.like_count), dislikes: num(r.dislike_count) });
  return out;
}

// เรียงฝั่งหน้าสำหรับรายการที่โหลดมาทั้งชุด (Item Build / Combo ≤ 200 รายการ) ให้ผลเหมือนที่ SQL ทำกับ Draft / Tier List:
// dislikes = เฉพาะที่มีไม่ถูกใจ ≥ 1 เรียงไม่ถูกใจมากสุด · ratio = เฉพาะโหวต ≥ RATIO_MIN_VOTES เรียงสัดส่วนไม่ถูกใจสูงสุด · เท่ากันคงลำดับเดิม (ล่าสุดก่อน)
export function sortByReactions<T extends ReactionStat>(items: T[], sort: ModerationSort): T[] {
  if (sort === "newest") return items;
  const ratio = (i: T) => i.dislikes / (i.likes + i.dislikes);
  return items
    .filter((i) => i.dislikes > 0 && (sort !== "ratio" || i.likes + i.dislikes >= RATIO_MIN_VOTES))
    .sort((a, b) => (sort === "ratio" ? ratio(b) - ratio(a) : 0) || b.dislikes - a.dislikes);
}

// Item Build ที่เผยแพร่แล้ว (รวมที่ถูกซ่อน) — แอดมินอ่านได้ทั้งหมดผ่าน RLS; ซ่อน/ลบใช้ setBuildHidden / deleteBuild ใน userBuilds.ts
export async function listPublishedBuilds(): Promise<ModerationBuild[]> {
  const { data, error } = await db
    .from("user_builds")
    .select("id, owner_id, name, hidden, published_at, heroes(name)")
    .eq("is_public", true)
    .order("published_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message || t("โหลดรายการไม่สำเร็จ"));
  const rows = ((data ?? []) as any[]).map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    name: r.name ?? "",
    author: null as PublicAuthor | null,
    heroName: r.heroes?.name ?? "",
    hidden: r.hidden === true,
    publishedAt: r.published_at ?? null,
  }));
  const [authors, stats] = await Promise.all([
    getPublicAuthors(rows.map((row) => row.ownerId)),
    getAdminReactionStats("build", rows.map((row) => row.id)),
  ]);
  const byId = new Map(authors.map((author) => [author.id, author]));
  return rows.map((row) => ({
    ...row,
    author: byId.get(row.ownerId) ?? null,
    likes: stats.get(row.id)?.likes ?? 0,
    dislikes: stats.get(row.id)?.dislikes ?? 0,
  }));
}

export interface AdminCommunityMacro {
  id: string; ownerId: string; title: string; description: string;
  stepCount: number; version: number; hidden: boolean; publishedAt: string; author: PublicAuthor | null;
}
export interface AdminCommunityGuide {
  id: string; slug: string; ownerId: string; title: string; excerpt: string;
  hidden: boolean; publishedAt: string | null; updatedAt: string | null; author: PublicAuthor | null;
}

export async function listAdminCommunityMacros(q: string): Promise<AdminCommunityMacro[]> {
  const { data, error } = await rpc("admin_list_community_macros", { p_q: q.trim() || null, p_limit: MODERATION_LIMIT });
  if (error) throw new Error(error.message || t("โหลดรายการ Macro ไม่สำเร็จ"));
  const rows = (data ?? []) as Record<string, unknown>[];
  const authors = await getPublicAuthors(rows.map((r) => String(r.owner_id)));
  const byId = new Map(authors.map((a) => [a.id, a]));
  return rows.map((r) => ({
    id: String(r.id), ownerId: String(r.owner_id), title: String(r.title ?? ""),
    description: String(r.description ?? ""), stepCount: num(r.step_count), version: num(r.version),
    hidden: r.hidden === true, publishedAt: String(r.published_at ?? ""), author: byId.get(String(r.owner_id)) ?? null,
  }));
}
export async function setAdminMacroHidden(id: string, hidden: boolean): Promise<void> {
  const { error } = await rpc("admin_set_community_macro_hidden", { p_id: id, p_hidden: hidden });
  if (error) throw new Error(error.message || t("ทำรายการไม่สำเร็จ"));
}
export async function deleteAdminMacro(id: string): Promise<void> {
  const { error } = await rpc("admin_delete_community_macro", { p_id: id });
  if (error) throw new Error(error.message || t("ลบ Macro ไม่สำเร็จ"));
}
export async function listAdminCommunityGuides(q: string): Promise<AdminCommunityGuide[]> {
  const { data, error } = await rpc("admin_list_community_guides", { p_q: q.trim() || null, p_limit: MODERATION_LIMIT });
  if (error) throw new Error(error.message || t("โหลดรายการคู่มือไม่สำเร็จ"));
  const rows = (data ?? []) as Record<string, unknown>[];
  const authors = await getPublicAuthors(rows.map((r) => String(r.author_id)));
  const byId = new Map(authors.map((a) => [a.id, a]));
  return rows.map((r) => ({
    id: String(r.id), slug: String(r.slug), ownerId: String(r.author_id), title: String(r.title ?? ""),
    excerpt: String(r.excerpt ?? ""), hidden: r.status === "hidden",
    publishedAt: r.published_at ? String(r.published_at) : null,
    updatedAt: r.updated_at ? String(r.updated_at) : null, author: byId.get(String(r.author_id)) ?? null,
  }));
}
export async function setAdminGuideHidden(id: string, hidden: boolean): Promise<void> {
  const { error } = await rpc("admin_set_community_guide_hidden", { p_id: id, p_hidden: hidden });
  if (error) throw new Error(error.message || t("ทำรายการไม่สำเร็จ"));
}
export async function deleteAdminGuide(id: string): Promise<void> {
  const { error } = await rpc("admin_delete_community_guide", { p_id: id });
  if (error) throw new Error(error.message || t("ลบคู่มือไม่สำเร็จ"));
}
