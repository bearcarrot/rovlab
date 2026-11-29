import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path: string) => readFile(new URL(path, import.meta.url), "utf8");

test("Pro source mutations are admin-only, locked, transactional, and audited", async () => {
  const sql = await read("../../supabase/migrations/20261123115352_admin_manage_pro_sources.sql");
  assert.match(sql, /public\.is_admin\(\)/);
  assert.match(sql, /for update/i);
  assert.match(sql, /update public\.hero_stats[\s\S]*source_key = v_new_key[\s\S]*rank_tier = v_new_rank_tier/i);
  assert.match(sql, /delete from public\.hero_stats[\s\S]*where source_key = p_source_key/i);
  assert.match(sql, /insert into public\.admin_audit_log[\s\S]*'manage_pro_source'/i);
  assert.match(sql, /revoke all on function public\.admin_manage_pro_source_v1[^;]*from public, anon/i);
  assert.match(sql, /grant execute on function public\.admin_manage_pro_source_v1[^;]*to authenticated/i);
});

test("Pro source management requires an explicit delete confirmation in the Admin UI", async () => {
  const ui = await read("../../src/features/admin/ProStatsImport.tsx");
  // The shared confirm dialog (features/community/confirm.tsx) replaced window.confirm; the delete must still wait for it.
  assert.match(ui, /const confirmed = await confirmDialog\(\{[\s\S]*?danger: true,[\s\S]*?\}\);\s*if \(!confirmed\) return;/);
  assert.match(ui, /admin_manage_pro_source_v1/);
  assert.match(ui, /p_action: "update"/);
  assert.match(ui, /p_action: "delete"/);
  assert.match(ui, /refreshProSources\(\)/);
});

test("edit and delete buttons share the row equally (two columns, full width, wrap instead of overflowing)", async () => {
  const ui = await read("../../src/features/admin/ProStatsImport.tsx");
  assert.match(ui, /const pairBtn = "h-auto min-h-11 w-full whitespace-normal px-3 text-center leading-tight";/);
  const row = ui.slice(ui.indexOf("{selectedSource && !newSource && !editingSource && ("), ui.indexOf("{editingSource && selectedSource && ("));
  assert.match(row, /<div className="grid grid-cols-2 gap-2">/);
  assert.match(row, /className=\{cn\(btn, pairBtn, "border border-border bg-bg-raised hover:border-text-faint"\)\}[\s\S]*?แก้ไขรายการ/);
  assert.match(row, /className=\{cn\(btn, pairBtn, "border border-loss\/30 text-loss hover:bg-loss\/10"\)\}[\s\S]*?ลบรายการและสถิติ/);
});
