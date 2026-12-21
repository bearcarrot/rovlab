import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const migration = readFileSync(new URL("supabase/migrations/20261221070000_hero_video_refresh_lease.sql", root), "utf8")
  .replace(/--[^\n]*/g, "");
const edge = readFileSync(new URL("supabase/functions/hero-videos/index.ts", root), "utf8");

function functionSql(name: string) {
  const pattern = "create or replace function public\\." + name + "\\([\\s\\S]*?\\$\\$;";
  const match = migration.match(new RegExp(pattern, "i"));
  assert.ok(match, "missing SQL function public." + name);
  return match[0];
}

test("Hero Videos refresh lease table is RLS-enabled and inaccessible to client roles", () => {
  assert.match(migration, /create table if not exists public\.hero_video_refresh_locks/i);
  assert.match(migration, /hero_id uuid primary key references public\.heroes\s*\(id\) on delete cascade/i);
  assert.match(migration, /alter table public\.hero_video_refresh_locks enable row level security/i);
  assert.match(migration, /revoke all on public\.hero_video_refresh_locks from public, anon, authenticated, service_role/i);
});

test("lease acquisition is atomic, bounded, and executable only by service_role", () => {
  const sql = functionSql("try_acquire_hero_video_refresh_lock");
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /greatest\(15, least\(coalesce\(p_lease_seconds, 180\), 300\)\)/i);
  assert.match(sql, /on conflict \(hero_id\) do update/i);
  assert.match(sql, /where public\.hero_video_refresh_locks\.expires_at <= clock_timestamp\(\)/i);
  assert.match(migration, /revoke all on function public\.try_acquire_hero_video_refresh_lock\(uuid, uuid, integer\)\s+from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.try_acquire_hero_video_refresh_lock\(uuid, uuid, integer\)\s+to service_role/i);
});

test("lease release is owner-scoped and the Edge Function fails closed without a lease", () => {
  const sql = functionSql("release_hero_video_refresh_lock");
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = ''/i);
  assert.match(sql, /where hero_id = p_hero_id\s+and owner = p_owner/i);
  assert.match(edge, /rpc\("try_acquire_hero_video_refresh_lock"/);
  assert.match(edge, /if \(acquireError\)[\s\S]*?return fallback\("unavailable"\)/);
  assert.match(edge, /if \(acquired !== true\) return fallback\("unavailable"\)/);
  assert.match(edge, /finally \{[\s\S]*?rpc\("release_hero_video_refresh_lock"/);
});
