import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8")
  .replace(/^\s*--.*$/gm, "");

test("Coach AI quota returns remaining uses from the same atomic RPC and exempts admins", () => {
  const sql = read("20261212140000_ai_coach_quota_status.sql");
  assert.match(sql, /drop function if exists public\.consume_ai_quota\(uuid, integer\)/i);
  assert.match(sql, /returns jsonb/i);
  assert.match(sql, /a\.role in \('admin', 'super_admin'\)/i);
  assert.match(sql, /'allowed', true[\s\S]*?'unlimited', true/i);
  assert.match(sql, /'remaining', greatest\(0, p_limit - v\)/i);
  assert.match(sql, /revoke all on function public\.consume_ai_quota\(uuid, integer\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.consume_ai_quota\(uuid, integer\) to service_role/i);
});

test("Game Analysis exempts admins from personal quota but retains the global Gemini cap", () => {
  const sql = read("20261212120000_admin_ocr_quota_bypass.sql");
  assert.match(sql, /a\.role in \('admin', 'super_admin'\)/i);
  assert.match(sql, /if not v_is_admin then[\s\S]*?insert into public\.ocr_usage/i);
  assert.match(sql, /insert into public\.ocr_usage_global/i);
  assert.match(sql, /where g\.n < p_global_limit/i);
  assert.match(sql, /'user_unlimited', v_is_admin/i);
  assert.match(sql, /if not v_is_admin then[\s\S]*?update public\.ocr_usage/i);
});

test("Combo lane guard supports flex lanes and runs on inserts and hero-set edits", () => {
  const sql = read("20261212130000_combo_unique_lane_guard.sql");
  assert.match(sql, /with recursive selected as/i);
  assert.match(sql, /unnest\(s\.lanes\)/i);
  assert.match(sql, /not \(lane_option\.lane = any\(w\.used_lanes\)\)/i);
  assert.match(sql, /if tg_op = 'insert' then[\s\S]*?combo_hero_lanes_ok\(new\.hero_ids\)/i);
  assert.match(sql, /new\.hero_ids is distinct from old\.hero_ids and not public\.combo_hero_lanes_ok/i);
  assert.match(sql, /detail = 'INVALID_LANES'/i);
});
