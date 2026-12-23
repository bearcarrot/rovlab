import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

test("hero_item_stats cannot lower its privacy cohort below five players", () => {
  const sql = read("supabase/migrations/20261223003500_security_hardening_185.sql");
  assert.match(sql, /greatest\(coalesce\(p_min_users,\s*5\),\s*5\)/i);
  assert.match(sql, /RAISE EXCEPTION 'hero_item_stats privacy threshold is not clamped to five'/);
});

test("admin-only community report RPC is not executable by anon", () => {
  const sql = read("supabase/migrations/20261223003500_security_hardening_185.sql");
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.admin_update_community_content_report\(uuid,\s*text\) FROM PUBLIC, anon/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.admin_update_community_content_report\(uuid,\s*text\) TO authenticated/i);
  assert.match(sql, /has_function_privilege\('anon',\s*v_admin_rpc,\s*'EXECUTE'\)/i);
});

test("all production-drifted Edge Functions use bounded streaming JSON parsing", () => {
  const functions = [
    "avatar",
    "scoreboard-ocr",
    "game-fetch",
    "ai-coach",
    "pro-stats",
    "push",
  ];
  for (const name of functions) {
    const source = read(`supabase/functions/${name}/index.ts`);
    assert.match(source, /import \{ readJsonBounded \} from ["']\.\.\/\.\.\/functions\/|import \{ readJsonBounded \} from ["']\.\.\/_shared\/request\.ts["']/i, name);
    assert.match(source, /readJsonBounded\(req,\s*[\d_]+\)/, name);
  }
});

test("avatar and cover objects are not cached as immutable for one year", () => {
  const source = read("supabase/functions/avatar/index.ts");
  assert.match(source, /cache-control": "public, max-age=0, s-maxage=300, stale-while-revalidate=60"/);
  assert.doesNotMatch(source, /max-age=31536000, immutable/);
});

test("pg_net cannot be called directly by API roles", () => {
  const sql = read("supabase/migrations/20261223003500_security_hardening_185.sql");
  assert.match(sql, /REVOKE USAGE ON SCHEMA net FROM PUBLIC, anon, authenticated, service_role/i);
  for (const fn of ["http_collect_response", "http_delete", "http_get", "http_post"]) {
    assert.match(sql, new RegExp(`REVOKE EXECUTE ON FUNCTION net\\.${fn}\\(`, "i"));
  }
  assert.match(sql, /API roles must not queue arbitrary pg_net HTTP requests/);
});
