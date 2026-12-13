import { supabase } from "@/lib/supabase";
import { sanitizeScenario } from "@/features/macro/scenarioJson";
import type { Scenario } from "@/features/macro/scenario";
import { t } from "@/i18n";

export type MyMacroVisibility = "private" | "public";

export interface MyMacroSummary {
  id: string;
  sourceScenarioId: string;
  title: string;
  description: string;
  version: number;
  stepCount: number;
  visibility: MyMacroVisibility;
  updatedAt: string;
}

export interface MyMacro extends MyMacroSummary {
  scenario: Scenario;
}

function check(error: { message?: string; code?: string } | null): void {
  if (error) throw new Error(error.message || t("เกิดข้อผิดพลาด"));
}

const makeId = () => crypto.randomUUID().replace(/-/g, "");

function readScenario(data: unknown, sourceId: string): Scenario {
  const scenario = sanitizeScenario(data, makeId, Date.now(), true);
  if (!scenario || scenario.id !== sourceId) throw new Error(t("ข้อมูล Scenario ไม่ถูกต้อง"));
  return scenario;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toSummary(row: any): MyMacroSummary {
  return {
    id: row.id,
    sourceScenarioId: row.source_scenario_id,
    title: row.title ?? "",
    description: row.description ?? "",
    version: row.version ?? 1,
    stepCount: row.step_count ?? 0,
    visibility: row.visibility === "public" ? "public" : "private",
    updatedAt: row.updated_at,
  };
}

export async function listMyMacros(userId: string): Promise<MyMacroSummary[]> {
  const { data, error } = await supabase
    .from("community_macros")
    .select("id, source_scenario_id, title, description, version, step_count, visibility, updated_at")
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false });
  check(error);
  return (data ?? []).map(toSummary);
}

export async function getMyMacro(userId: string, id: string): Promise<MyMacro> {
  const { data, error } = await supabase
    .from("community_macros")
    .select("id, source_scenario_id, title, description, version, step_count, visibility, updated_at, data")
    .eq("owner_id", userId)
    .eq("id", id)
    .single();
  check(error);
  if (!data) throw new Error(t("ไม่พบ Macro นี้"));
  return { ...toSummary(data), scenario: readScenario(data.data, data.source_scenario_id) };
}

export async function getMyMacroBySourceId(
  userId: string,
  sourceScenarioId: string,
): Promise<Pick<MyMacroSummary, "id" | "version" | "visibility"> | null> {
  const { data, error } = await supabase
    .from("community_macros")
    .select("id, version, visibility")
    .eq("owner_id", userId)
    .eq("source_scenario_id", sourceScenarioId)
    .maybeSingle();
  check(error);
  return data ? {
    id: data.id,
    version: data.version,
    visibility: data.visibility === "public" ? "public" : "private",
  } : null;
}

/**
 * Explicit, user-triggered Cloud save. Existing rows are updated only when their
 * version still matches the version observed by the caller (optimistic concurrency).
 * New rows are Private; existing Public rows stay Public.
 */
export async function syncMyMacro(input: {
  userId: string;
  scenario: Scenario;
  expectedVersion: number | null;
}): Promise<{ version: number; visibility: MyMacroVisibility }> {
  const payload = JSON.stringify(input.scenario);
  if (new TextEncoder().encode(payload).length > 262144) {
    throw new Error(t("Scenario มีขนาดเกิน 256 KB กรุณาลดจำนวนรายละเอียดก่อนบันทึก Cloud"));
  }
  if (input.scenario.steps.length < 1 || input.scenario.steps.length > 30) {
    throw new Error(t("จำนวน Step ไม่ถูกต้อง"));
  }

  const { data: existing, error: lookupError } = await supabase
    .from("community_macros")
    .select("id, version, visibility")
    .eq("owner_id", input.userId)
    .eq("source_scenario_id", input.scenario.id)
    .maybeSingle();
  check(lookupError);

  if ((existing?.version ?? null) !== input.expectedVersion) {
    throw new Error(t("ข้อมูล Cloud เปลี่ยนแปลงแล้ว กรุณาโหลดรายการใหม่ก่อนบันทึก"));
  }

  const now = new Date().toISOString();
  if (existing) {
    const nextVersion = existing.version + 1;
    const { data, error } = await supabase
      .from("community_macros")
      .update({
        title: input.scenario.name.slice(0, 60) || "Macro",
        data: input.scenario,
        step_count: input.scenario.steps.length,
        version: nextVersion,
        updated_at: now,
        ...(existing.visibility === "public" ? { published_at: now } : {}),
      })
      .eq("id", existing.id)
      .eq("owner_id", input.userId)
      .eq("version", input.expectedVersion)
      .select("version, visibility")
      .maybeSingle();
    check(error);
    if (!data) throw new Error(t("มีการบันทึก Macro จากอุปกรณ์อื่นแล้ว กรุณาโหลด Cloud ก่อนแก้ไขต่อ"));
    return { version: data.version, visibility: data.visibility === "public" ? "public" : "private" };
  }

  const { data, error } = await supabase
    .from("community_macros")
    .insert({
      owner_id: input.userId,
      source_scenario_id: input.scenario.id,
      title: input.scenario.name.slice(0, 60) || "Macro",
      description: "",
      data: input.scenario,
      step_count: input.scenario.steps.length,
      visibility: "private",
      version: 1,
      published_at: now,
      updated_at: now,
    })
    .select("version, visibility")
    .single();
  if (error?.code === "23505") throw new Error(t("Macro นี้ถูกบันทึกจากอีกอุปกรณ์แล้ว กรุณาโหลดรายการใหม่"));
  check(error);
  if (!data) throw new Error(t("บันทึก Macro ขึ้น Cloud ไม่สำเร็จ"));
  return { version: data.version, visibility: "private" };
}
