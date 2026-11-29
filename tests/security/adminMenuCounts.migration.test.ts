import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/security/adminMenuCounts.migration.test.ts
const sql = readFileSync(new URL("../../supabase/migrations/20261129100000_admin_menu_counts.sql", import.meta.url), "utf8");
const code = sql.replace(/^\s*--.*$/gm, "");

test("admin_menu_counts is admin-only, read-only and returns the four badge counts", () => {
  assert.match(code, /create or replace function public\.admin_menu_counts\(\)\s+returns jsonb language plpgsql stable security definer set search_path = '' as \$fn\$/);
  assert.match(code, /if not public\.is_admin\(\) then\s+raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';/);
  // each count mirrors the RPC the admin page already uses, so badge and page agree
  assert.match(code, /'contact', \(select count\(\*\) from public\.contact_messages where status = 'new'\)/);
  assert.match(code, /'verified_rank', \(select count\(\*\) from public\.rank_verification_requests q join public\.profiles p on p\.id = q\.user_id where q\.status = 'pending'\)/);
  assert.match(code, /'coach', \(select count\(\*\) from public\.coach_feedback where rating = 'dislike' and status = 'new'\)/);
  assert.match(code, /'community_reports', \(select count\(\*\) from public\.community_content_reports where status = 'new'\)/);
  assert.doesNotMatch(code, /\b(insert|update|delete|alter|drop|truncate)\b/i, "creates one function, changes nothing else");
});

test("grants: signed-in callers (checked inside) and service_role, never anon or PUBLIC", () => {
  assert.match(code, /revoke all on function public\.admin_menu_counts\(\) from public, anon;/);
  assert.match(code, /grant execute on function public\.admin_menu_counts\(\) to authenticated, service_role;/);
  assert.doesNotMatch(code, /to [^;]*\banon\b/);
});

test("rollback is spelled out and PostgREST reloads", () => {
  assert.match(sql, /-- Rollback: drop function public\.admin_menu_counts\(\);/);
  assert.match(code, /notify pgrst, 'reload schema';\s*$/);
});
