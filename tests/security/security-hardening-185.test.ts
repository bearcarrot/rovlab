import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

test("hero_item_stats cannot lower its privacy cohort below five players", () => {
  const sql = read("supabase/migrations/20261223005538_security_hardening_185.sql");
  assert.match(sql, /greatest\(coalesce\(p_min_users,\s*5\),\s*5\)/i);
  assert.match(sql, /regexp_replace\(lower\(pg_get_functiondef/i);
  assert.match(sql, /greatest\(coalesce\(p_min_users,5\),5\)/i);
  assert.match(sql, /RAISE EXCEPTION 'hero_item_stats privacy threshold is not clamped to five'/);
});

test("admin-only community report RPC is not executable by anon", () => {
  const sql = read("supabase/migrations/20261223005538_security_hardening_185.sql");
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
