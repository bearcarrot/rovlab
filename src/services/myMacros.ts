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
  /** Hidden from the Community by an admin. Only meaningful for Public macros. */
  hidden: boolean;
  updatedAt: string;
}

export interface MyMacro extends MyMacroSummary {
  scenario: Scenario;
}

type DbError = { message?: string; code?: string } | null;

function check(error: DbError): void {
  if (error) throw new Error(error.message || t("เกิดข้อผิดพลาด"));
}

/** Databases that haven't applied the moderation migration yet have no `hidden` column. */
export const missingHiddenColumn = (error: DbError) =>
  !!error && (error.code === "42703" || /hidden.*does not exist|column .*hidden/i.test(error.message ?? ""));

const makeId = () => crypto.randomUUID().replace(/-/g, "");
const MY_MACRO_LIMIT = 100;
const LIST_COLS = "id, source_scenario_id, title, description, version, step_count, visibility, updated_at";

// Remember the Cloud version this device last loaded/saved so a stale save (edited elsewhere in between) is detected.
const versionKey = (userId: string, sourceId: string) => `rovlab:macro-cloud:${userId}:${sourceId}`;
export function rememberMyMacroVersion(userId: string, sourceId: string, version: number): void {
  try { localStorage.setItem(versionKey(userId, sourceId), String(version)); } catch { /* storage unavailable */ }
}
export function getRememberedMyMacroVersion(userId: string, sourceId: string): number | null {
  try {
    const raw = localStorage.getItem(versionKey(userId, sourceId));
    const value = raw === null ? NaN : Number(raw);
    return Number.isInteger(value) ? value : null;
  } catch { return null; }
}
export function forgetMyMacroVersion(userId: string, sourceId: string): void {
  try { localStorage.removeItem(versionKey(userId, sourceId)); } catch { /* storage unavailable */ }
}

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
    hidden: row.hidden === true,
    updatedAt: row.updated_at,
  };
}

export async function listMyMacros(userId: string): Promise<MyMacroSummary[]> {
  const run = async (cols: string) => (await supabase
    .from("community_macros")
    .select(cols)
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false })
    .limit(MY_MACRO_LIMIT)) as unknown as { data: unknown[] | null; error: DbError };
  let result = await run(`${LIST_COLS}, hidden`);
  if (missingHiddenColumn(result.error)) result = await run(LIST_COLS);
  check(result.error);
  return (result.data ?? []).map(toSummary);
}

export async function getMyMacro(userId: string, id: string): Promise<MyMacro> {
  const { data, error } = await supabase
    .from("community_macros")
    .select("id, source_scenario_id, title, description, version, step_count, visibility, updated_at, data")
    .eq("owner_id", userId)
    .eq("id", id)
    .maybeSingle();
  check(error);
  if (!data) throw new Error(t("ไม่พบ Macro นี้"));
  return { ...toSummary(data), scenario: readScenario(data.data, data.source_scenario_id) };
}

export async function getMyMacroBySourceId(
  userId: string,
  sourceScenarioId: string,
): Promise<Pick<MyMacroSummary, "id" | "version" | "visibility" | "hidden"> | null> {
  const run = async (cols: string) => (await supabase
    .from("community_macros")
    .select(cols)
    .eq("owner_id", userId)
    .eq("source_scenario_id", sourceScenarioId)
    .maybeSingle()) as unknown as { data: Record<string, unknown> | null; error: DbError };
  let result = await run("id, version, visibility, hidden");
  if (missingHiddenColumn(result.error)) result = await run("id, version, visibility");
  check(result.error);
  const row = result.data;
  return row ? {
    id: String(row.id),
    version: Number(row.version),
    visibility: row.visibility === "public" ? "public" : "private",
    hidden: row.hidden === true,
  } : null;
}

/**
 * Explicit, user-triggered Cloud save. The caller passes the Cloud version it just observed
 * (null = no Cloud row yet). Updates are applied only if that version is still current, so the
 * write is atomic and needs no second lookup. Editing never re-publishes: visibility and
 * `published_at` are left untouched; new rows are Private.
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

  const now = new Date().toISOString();
  const title = input.scenario.name.slice(0, 60) || "Macro";

  if (input.expectedVersion !== null) {
    const { data, error } = await supabase
      .from("community_macros")
      .update({
        title,
        data: input.scenario,
        step_count: input.scenario.steps.length,
        version: input.expectedVersion + 1,
        updated_at: now,
      })
      .eq("owner_id", input.userId)
      .eq("source_scenario_id", input.scenario.id)
      .eq("version", input.expectedVersion)
      .select("version, visibility")
      .maybeSingle();
    check(error);
    if (!data) throw new Error(t("มีการบันทึก Macro จากอุปกรณ์อื่นแล้ว กรุณาโหลด Cloud ก่อนแก้ไขต่อ"));
    rememberMyMacroVersion(input.userId, input.scenario.id, data.version);
    return { version: data.version, visibility: data.visibility === "public" ? "public" : "private" };
  }

  const { data, error } = await supabase
    .from("community_macros")
    .insert({
      owner_id: input.userId,
      source_scenario_id: input.scenario.id,
      title,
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
  rememberMyMacroVersion(input.userId, input.scenario.id, data.version);
  return { version: data.version, visibility: "private" };
}
