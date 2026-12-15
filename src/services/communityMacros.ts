import { supabase } from "@/lib/supabase";
import { sanitizeScenario } from "@/features/macro/scenarioJson";
import type { Scenario } from "@/features/macro/scenario";
import { shortIdToUuid } from "@/features/share/shareId";
import { escapeLike } from "@/lib/escapeLike";
import { forgetMyMacroVersion, getMyMacroBySourceId, missingHiddenColumn, rememberMyMacroVersion } from "@/services/myMacros";
import { t } from "@/i18n";

export interface CommunityMacro {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  version: number;
  stepCount: number;
  publishedAt: string;
  scenario: Scenario;
}
export interface CommunityMacroSummary {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  version: number;
  stepCount: number;
  publishedAt: string;
}

function check(error: { message?: string } | null): void {
  if (error) throw new Error(error.message || t("เกิดข้อผิดพลาด"));
}
const makeId = () => crypto.randomUUID().replace(/-/g, "");

function toScenario(data: unknown): Scenario {
  const value = sanitizeScenario(data, makeId, Date.now(), true);
  if (!value) throw new Error(t("ข้อมูล Scenario ไม่ถูกต้อง"));
  return value;
}

/**
 * Publish (or re-publish) a Cloud macro to the Community. The write is guarded by the version just
 * observed, so it can't silently clobber a newer Cloud copy, and `published_at` only moves when the
 * macro actually becomes public (editing a public macro never bumps it to the top of the feed).
 * Admin-hidden macros can't be re-published by their owner.
 */
export async function publishCommunityMacro(input: {
  userId: string;
  scenario: Scenario;
  title: string;
  description: string;
}): Promise<string> {
  const title = input.title.trim().slice(0, 60);
  const description = input.description.trim().slice(0, 300);
  if (!title) throw new Error(t("กรุณาระบุชื่อ Scenario"));
  if (new TextEncoder().encode(JSON.stringify(input.scenario)).length > 262144) {
    throw new Error(t("Scenario มีขนาดเกิน 256 KB กรุณาลดจำนวนรายละเอียดก่อนเผยแพร่"));
  }

  const existing = await getMyMacroBySourceId(input.userId, input.scenario.id);
  if (existing?.hidden) throw new Error(t("Macro นี้ถูกซ่อนโดยแอดมิน จึงเผยแพร่ใน Community ไม่ได้"));

  const now = new Date().toISOString();
  const fields = {
    title,
    description,
    data: input.scenario,
    step_count: input.scenario.steps.length,
    visibility: "public",
    updated_at: now,
  };

  if (existing) {
    const nextVersion = existing.version + 1;
    const { data, error } = await supabase
      .from("community_macros")
      .update({ ...fields, version: nextVersion, ...(existing.visibility === "public" ? {} : { published_at: now }) })
      .eq("id", existing.id)
      .eq("owner_id", input.userId)
      .eq("version", existing.version)
      .select("id")
      .maybeSingle();
    check(error);
    if (!data) throw new Error(t("มีการบันทึก Macro จากอุปกรณ์อื่นแล้ว กรุณาโหลด Cloud ก่อนแก้ไขต่อ"));
    rememberMyMacroVersion(input.userId, input.scenario.id, nextVersion);
    return data.id as string;
  }

  const { data, error } = await supabase
    .from("community_macros")
    .insert({ ...fields, owner_id: input.userId, source_scenario_id: input.scenario.id, version: 1, published_at: now })
    .select("id")
    .single();
  check(error);
  if (!data) throw new Error(t("เผยแพร่ Scenario ไม่สำเร็จ"));
  rememberMyMacroVersion(input.userId, input.scenario.id, 1);
  return data.id;
}

export async function listCommunityMacros(args: {
  q: string;
  offset: number;
  limit: number;
}): Promise<CommunityMacroSummary[]> {
  const term = args.q.trim();
  const build = (withHidden: boolean) => {
    let query = supabase
      .from("community_macros")
      .select("id, owner_id, title, description, version, step_count, published_at")
      .eq("visibility", "public");
    if (withHidden) query = query.eq("hidden", false);
    query = query.order("published_at", { ascending: false }).range(args.offset, args.offset + args.limit - 1);
    if (term) query = query.ilike("title", `%${escapeLike(term)}%`);
    return query;
  };
  let { data, error } = await build(true);
  // Older Preview databases may not have the additive moderation column until its migration is applied.
  if (missingHiddenColumn(error)) {
    const result = await build(false);
    data = result.data;
    error = result.error;
  }
  check(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description ?? "",
    version: row.version,
    stepCount: row.step_count,
    publishedAt: row.published_at,
  }));
}

export async function getOwnedCommunityMacro(userId: string, scenarioId: string): Promise<{ id: string; visibility: "public" | "private" } | null> {
  const { data, error } = await supabase.from("community_macros").select("id, visibility")
    .eq("owner_id", userId).eq("source_scenario_id", scenarioId).maybeSingle();
  check(error);
  return data ? { id: data.id, visibility: data.visibility } : null;
}

export async function setCommunityMacroVisibility(userId: string, scenarioId: string, visibility: "public" | "private"): Promise<void> {
  const { error } = await supabase.from("community_macros").update({ visibility, updated_at: new Date().toISOString() })
    .eq("owner_id", userId).eq("source_scenario_id", scenarioId);
  check(error);
}

export async function deleteCommunityMacro(userId: string, scenarioId: string): Promise<void> {
  const { error } = await supabase.from("community_macros").delete()
    .eq("owner_id", userId).eq("source_scenario_id", scenarioId);
  check(error);
  forgetMyMacroVersion(userId, scenarioId);
}

export async function getCommunityMacro(id: string): Promise<CommunityMacro> {
  const uuid = shortIdToUuid(id);
  if (!uuid) throw new Error(t("ไม่พบ Scenario นี้ หรือเจ้าของนำออกจาก Community แล้ว"));
  const build = (withHidden: boolean) => {
    let query = supabase
      .from("community_macros")
      .select("id, owner_id, title, description, version, step_count, published_at, data")
      .eq("id", uuid)
      .eq("visibility", "public");
    if (withHidden) query = query.eq("hidden", false);
    return query.maybeSingle();
  };
  let { data, error } = await build(true);
  if (missingHiddenColumn(error)) {
    const fallback = await build(false);
    data = fallback.data;
    error = fallback.error;
  }
  check(error);
  if (!data) throw new Error(t("ไม่พบ Scenario นี้ หรือเจ้าของนำออกจาก Community แล้ว"));
  return {
    id: data.id,
    ownerId: data.owner_id,
    title: data.title,
    description: data.description ?? "",
    version: data.version,
    stepCount: data.step_count,
    publishedAt: data.published_at,
    scenario: toScenario(data.data),
  };
}
