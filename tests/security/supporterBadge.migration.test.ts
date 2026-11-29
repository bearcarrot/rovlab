import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../../supabase/migrations/20261128130000_supporter_badge.sql", import.meta.url), "utf8");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fnBlock = (name: string) => {
  const start = sql.search(new RegExp(`create (or replace )?function public\\.${name}\\(`));
  assert.ok(start >= 0, `${name} is created`);
  const end = sql.indexOf("$fn$;", start);
  return sql.slice(start, end);
};

test("supporters table is private and stores no money or expiry data", () => {
  assert.match(sql, /create table public\.supporters \(/);
  assert.match(sql, /user_id uuid primary key references auth\.users\(id\) on delete cascade/);
  assert.match(sql, /alter table public\.supporters enable row level security;/);
  assert.match(sql, /revoke all on table public\.supporters from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create policy[^;]*supporters/i);
  const table = sql.slice(sql.indexOf("create table public.supporters"), sql.indexOf(");", sql.indexOf("create table public.supporters")));
  assert.doesNotMatch(table, /amount|price|channel|expire/i);
});

test("admin_set_supporter checks admin and target, and logs only real changes", () => {
  const fn = fnBlock("admin_set_supporter");
  assert.match(fn, /p_id uuid, p_on boolean, p_note text default null/);
  assert.match(fn, /security definer/);
  assert.match(fn, /set search_path = ''/);
  assert.match(fn, /if not public\.is_admin\(\) then/);
  assert.match(fn, /detail = 'FORBIDDEN'/);
  assert.match(fn, /detail = 'NOT_FOUND'/);
  assert.match(fn, /on conflict \(user_id\) do nothing/);
  assert.match(fn, /get diagnostics v_rows = row_count/);
  assert.match(fn, /'grant_supporter'/);
  assert.match(fn, /'revoke_supporter'/);
  // Same meta key as every other admin action, so the audit history shows the admin's note.
  assert.match(fn, /jsonb_build_object\('reason', v_note\)/);
  assert.match(sql, /revoke all on function public\.admin_set_supporter\(uuid, boolean, text\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.admin_set_supporter\(uuid, boolean, text\) to authenticated, service_role;/);
});

test("get_my_supporter_status is for signed-in users only", () => {
  const fn = fnBlock("get_my_supporter_status");
  assert.match(fn, /returns boolean/);
  assert.match(fn, /security definer/);
  assert.match(fn, /auth\.uid\(\)/);
  assert.match(sql, /revoke all on function public\.get_my_supporter_status\(\) from public, anon;/);
  assert.match(sql, /grant execute on function public\.get_my_supporter_status\(\) to authenticated, service_role;/);
});

// Live admin_audit_log_action_check on 2026-11-28 (25 values). Losing one would break that admin action.
const LIVE_ACTIONS = [
  "grant_admin", "revoke_admin", "remove_avatar", "clear_bio", "clear_game_name", "clear_contacts", "hide_comments",
  "unhide_comments", "set_role", "grant_verification", "update_verification", "revoke_verification", "suspend_account",
  "reinstate_account", "pin_comment", "unpin_comment", "hide_comment", "unhide_comment", "hide_community_draft",
  "unhide_community_draft", "delete_community_draft", "hide_tier_list", "unhide_tier_list", "delete_tier_list",
  "manage_pro_source",
];

test("audit action check keeps every existing action and adds the two supporter actions", () => {
  const m = sql.match(/add constraint admin_audit_log_action_check check \(action = any \(array\[([^\]]*)\]\)\)/);
  assert.ok(m, "constraint re-created");
  const values = [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  for (const a of LIVE_ACTIONS) assert.ok(values.includes(a), `keeps ${a}`);
  assert.ok(values.includes("grant_supporter") && values.includes("revoke_supporter"));
  assert.equal(values.length, LIVE_ACTIONS.length + 2);
});

test("admin_user_detail reports the supporter state", () => {
  assert.match(fnBlock("admin_user_detail"), /'is_supporter', exists \(select 1 from public\.supporters s where s\.user_id = p\.id\)/);
});

const RPCS: { fn: string; args: string; col: string; anon: boolean; publicGrant?: boolean }[] = [
  { fn: "list_comments", args: "text, uuid, text, integer, integer, uuid", col: "is_supporter", anon: true, publicGrant: true },
  { fn: "list_community_drafts", args: "text, text, integer, integer, uuid", col: "is_supporter", anon: true },
  { fn: "list_community_tier_lists", args: "text, text, integer, integer, uuid", col: "is_supporter", anon: true },
  { fn: "get_user_combo_meta", args: "uuid[]", col: "author_is_supporter", anon: true },
  { fn: "get_public_authors", args: "uuid[]", col: "is_supporter", anon: true },
  { fn: "get_public_profile_v2", args: "uuid", col: "is_supporter", anon: true },
  { fn: "following_feed", args: "integer, integer", col: "is_supporter", anon: false },
  { fn: "list_notifications", args: "integer", col: "actor_is_supporter", anon: false },
];

test("each author RPC is dropped, re-created with the flag last, and re-granted exactly", () => {
  for (const { fn, args, col, anon, publicGrant } of RPCS) {
    const drop = sql.indexOf(`drop function if exists public.${fn}(${args});`);
    const create = sql.indexOf(`create function public.${fn}(`);
    assert.ok(drop >= 0 && create > drop, `${fn}: drop then create`);
    const block = fnBlock(fn);
    const cols = block.match(/returns table\s*\(([\s\S]*?)\)\s*\n\s*language/i);
    assert.ok(cols, `${fn}: returns table`);
    assert.match(cols[1].trim(), new RegExp(`${col} boolean$`), `${fn}: ${col} is last`);
    assert.match(block, /security definer/);
    assert.match(block, /set search_path = ''/);
    assert.match(block, /stable/);
    const sig = esc(`public.${fn}(${args})`);
    if (anon) assert.match(sql, new RegExp(`grant execute on function ${sig} to anon, authenticated, service_role;`), `${fn}: anon+auth`);
    else {
      assert.match(sql, new RegExp(`grant execute on function ${sig} to authenticated, service_role;`), `${fn}: auth`);
      assert.match(sql, new RegExp(`revoke all on function ${sig} from public, anon;`), `${fn}: no anon`);
    }
    if (publicGrant) assert.match(sql, new RegExp(`grant execute on function ${sig} to public;`), `${fn}: keeps PUBLIC like production`);
  }
});

test("header spells out the rollback order (functions before the table)", () => {
  const header = sql.slice(0, sql.indexOf("create table public.supporters"));
  assert.match(header, /1\. run supabase\/rollback\/20261128_author_rpcs_before\.sql/);
  assert.match(header, /2\. re-apply 20261128120000_community_creator_identity_apply\.sql/);
  assert.match(header, /3\. drop function public\.admin_set_supporter\(uuid, boolean, text\), public\.get_my_supporter_status\(\);/);
  assert.match(header, /4\. drop table public\.supporters;/);
});

test("migration reloads PostgREST", () => {
  assert.match(sql.trimEnd(), /notify pgrst, 'reload schema';$/);
});

test("admin Users page: stats count supporters, list filters by supporter, nothing else changes", () => {
  const live = readFileSync(new URL("../../supabase/rollback/20261128_author_rpcs_before.sql", import.meta.url), "utf8");
  const block = (text: string, fn: string) => {
    const m = text.match(new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\([\\s\\S]*?\\$function\\$\\n`));
    assert.ok(m, `${fn} in ${text === sql ? "migration" : "rollback"}`);
    return m[0];
  };
  const statsNew = block(sql, "admin_user_stats");
  assert.equal(
    statsNew,
    block(live, "admin_user_stats").replace(
      "'suspended', (select count(*) from public.profiles where account_status = 'suspended')\n",
      "'suspended', (select count(*) from public.profiles where account_status = 'suspended'),\n    'supporters', (select count(*) from public.supporters)\n",
    ),
    "admin_user_stats = live definition + one key",
  );
  const listNew = block(sql, "admin_list_users");
  assert.equal(
    listNew,
    block(live, "admin_list_users").replace(
      "            when 'reported' then b.rep > 0\n",
      "            when 'reported' then b.rep > 0\n            when 'supporter' then exists (select 1 from public.supporters s where s.user_id = b.uid)\n",
    ),
    "admin_list_users = live definition + one filter branch",
  );
  assert.doesNotMatch(sql, /drop function if exists public\.(admin_list_users|admin_user_stats)\(/, "create or replace keeps the grants");
  assert.ok(sql.indexOf("FUNCTION public.admin_list_users(") > sql.indexOf("create table public.supporters ("), "after the table");
  assert.ok(sql.indexOf("FUNCTION public.admin_list_users(") < sql.indexOf("notify pgrst"), "before the PostgREST reload");
});
