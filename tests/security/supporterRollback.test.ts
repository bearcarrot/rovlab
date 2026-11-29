import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const PUBLIC_FNS: [string, string][] = [
  ["get_public_authors", "uuid[]"],
  ["get_user_combo_meta", "uuid[]"],
  ["list_community_drafts", "text, text, integer, integer, uuid"],
  ["list_community_tier_lists", "text, text, integer, integer, uuid"],
  ["list_comments", "text, uuid, text, integer, integer, uuid"],
  ["get_public_profile_v2", "uuid"],
];
const AUTH_ONLY_FNS: [string, string][] = [
  ["following_feed", "integer, integer"],
  ["list_notifications", "integer"],
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("rollback snapshot restores all nine author functions with their grants", () => {
  const sql = read("../../supabase/rollback/20261128_author_rpcs_before.sql");
  for (const [fn] of [...PUBLIC_FNS, ...AUTH_ONLY_FNS]) {
    assert.match(sql, new RegExp(`drop function if exists public\\.${fn}\\(`), `${fn} is dropped before re-create`);
  }
  assert.doesNotMatch(sql, /drop function if exists public\.admin_user_detail\(/);
  for (const [fn] of [...PUBLIC_FNS, ...AUTH_ONLY_FNS, ["admin_user_detail", "uuid"]]) {
    assert.match(sql, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\(`), `${fn} definition present`);
  }
  for (const [fn, args] of PUBLIC_FNS) {
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}\\(${esc(args)}\\) to anon, authenticated;`), `${fn} anon+auth`);
  }
  for (const [fn, args] of AUTH_ONLY_FNS) {
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}\\(${esc(args)}\\) to authenticated;`), `${fn} auth`);
    assert.doesNotMatch(sql, new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\) to anon`), `${fn} never anon`);
  }
});

// md5(pg_get_functiondef(oid)) in production on 2026-11-28. A hand edit of the snapshot breaks the rollback guarantee.
const CAPTURED_MD5: Record<string, string> = {
  admin_user_detail: "abe4a18ca0e46bcadbfbb70ff57ef200",
  following_feed: "8f80dcfe29748bc113ac000175893e4d",
  get_public_authors: "1c2910ff179413b50a55dc7228b90024",
  get_public_profile_v2: "7e65d01e7a98b24476046d46c6958a14",
  get_user_combo_meta: "0f0fc891c8130694f976de4a26735082",
  list_comments: "8f9def6a66e1a6d2d7975760fb5cbb9d",
  list_community_drafts: "dfee4c71745c11adcc27d69feaf88ed1",
  list_community_tier_lists: "9060665e44513af977f8b60f60e2ba8b",
  list_notifications: "6b9e7194bd54161b06de65c66833da62",
  // captured 2026-11-29 (admin Users page: supporter card + filter)
  admin_list_users: "a79a0f638982bbb12d94d25e52cf06a6",
  admin_user_stats: "f99b51a9afa90761f040363e5c7fd742",
};

test("rollback snapshot definitions are byte-identical to the captured production definitions", async () => {
  const { createHash } = await import("node:crypto");
  const sql = read("../../supabase/rollback/20261128_author_rpcs_before.sql");
  for (const [fn, md5] of Object.entries(CAPTURED_MD5)) {
    const m = sql.match(new RegExp(`-- >>> ${fn}\\n([\\s\\S]*?)\\n-- <<< ${fn}`));
    assert.ok(m, `${fn} block present`);
    assert.equal(createHash("md5").update(`${m[1]}\n`, "utf8").digest("hex"), md5, `${fn} unchanged`);
  }
});

test("rollback snapshot restores the two admin user RPCs with their exact grants (no anon)", () => {
  const sql = read("../../supabase/rollback/20261128_author_rpcs_before.sql");
  for (const [fn, args] of [["admin_list_users", "text, text, integer, integer, text, text, text, text"], ["admin_user_stats", ""]]) {
    assert.doesNotMatch(sql, new RegExp(`drop function if exists public\\.${fn}\\(`), `${fn}: same signature and return type, no drop`);
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\(${esc(args)}\\) from public;`));
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\(${esc(args)}\\) from anon;`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}\\(${esc(args)}\\) to authenticated;`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}\\(${esc(args)}\\) to service_role;`));
  }
});
