import { supabase } from "@/lib/supabase";
import { sanitizeScenario } from "@/features/macro/scenarioJson";
import type { Scenario } from "@/features/macro/scenario";
import { shortIdToUuid } from "@/features/share/shareId";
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
const missingHiddenColumn = (error: { code?: string; message?: string } | null) => !!error && (error.code === "42703" || /hidden.*does not exist|column .*hidden/i.test(error.message ?? ""));

function toScenario(data: unknown): Scenario {
  const value = sanitizeScenario(data, makeId, Date.now(), true);
  if (!value) throw new Error(t("ข้อมูล Scenario ไม่ถูกต้อง"));
  return value;
}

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

  const { data: existing, error: lookupError } = await supabase
    .from("community_macros")
    .select("id, version")
    .eq("owner_id", input.userId)
    .eq("source_scenario_id", input.scenario.id)
    .maybeSingle();
  check(lookupError);

  const now = new Date().toISOString();
  const row = {
    owner_id: input.userId,
    source_scenario_id: input.scenario.id,
    title,
    description,
    data: input.scenario,
    step_count: input.scenario.steps.length,
    visibility: "public",
    version: (existing?.version ?? 0) + 1,
    published_at: now,
    updated_at: now,
  };
  if (existing?.id) {
    const { error } = await supabase.from("community_macros").update(row).eq("id", existing.id);
    check(error);
    return existing.id as string;
  }
  const { data, error } = await supabase.from("community_macros").insert(row).select("id").single();
  check(error);
  if (!data) throw new Error(t("เผยแพร่ Scenario ไม่สำเร็จ"));
  return data.id;
}

export async function listCommunityMacros(args: {
  q: string;
  offset: number;
  limit: number;
}): Promise<CommunityMacroSummary[]> {
  let query = supabase
    .from("community_macros")
    .select("id, owner_id, title, description, version, step_count, published_at")
    .eq("visibility", "public")
    .eq("hidden", false)
    .order("published_at", { ascending: false })
    .range(args.offset, args.offset + args.limit - 1);
  const term = args.q.trim();
  if (term) query = query.ilike("title", `%${term}%`);
  let { data, error } = await query;
  // Older Preview databases may not have the additive moderation column until its migration is applied.
  if (missingHiddenColumn(error)) {
    let fallback = supabase.from("community_macros")
      .select("id, owner_id, title, description, version, step_count, published_at")
      .eq("visibility", "public").order("published_at", { ascending: false })
      .range(args.offset, args.offset + args.limit - 1);
    if (term) fallback = fallback.ilike("title", `%${term}%`);
    const result = await fallback;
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
}

export async function getCommunityMacro(id: string): Promise<CommunityMacro> {
  const uuid = shortIdToUuid(id);
  if (!uuid) throw new Error(t("ไม่พบ Scenario นี้ หรือเจ้าของนำออกจาก Community แล้ว"));
  let { data, error } = await supabase
    .from("community_macros")
    .select("id, owner_id, title, description, version, step_count, published_at, data")
    .eq("id", uuid)
    .eq("visibility", "public")
    .eq("hidden", false)
    .maybeSingle();
  if (missingHiddenColumn(error)) {
    const fallback = await supabase.from("community_macros")
      .select("id, owner_id, title, description, version, step_count, published_at, data")
      .eq("id", uuid).eq("visibility", "public").maybeSingle();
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
