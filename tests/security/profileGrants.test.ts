import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// public.profiles uses column-level UPDATE grants (20260930_profiles_public_and_avatars.sql). If the app sends a column
// the logged-in role cannot update, PostgreSQL rejects the WHOLE update with "permission denied for table profiles",
// so every profile save fails, not just that field (bug: preferred_lanes added in v1.1.0 without a grant).
// Run: node --experimental-strip-types --test tests/security/profileGrants.test.ts

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

/** Columns `authenticated` may UPDATE on public.profiles after replaying every migration's grant/revoke in order. */
function grantedUpdateColumns(): Set<string> {
  const dir = new URL("supabase/migrations/", root);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const cols = new Set<string>();
  const stmt = /\b(grant|revoke)\s+update\s*(?:\(([^)]*)\))?\s+on\s+(?:table\s+)?public\.profiles\s+(?:to|from)\s+([^;]+);/gi;
  for (const f of files) {
    const sql = readFileSync(new URL(f, dir), "utf8").replace(/--[^\n]*/g, "");
    for (const m of sql.matchAll(stmt)) {
      const [, verb, list, roles] = m;
      if (!/\bauthenticated\b/i.test(roles)) continue;
      const names = list ? list.split(",").map((c) => c.trim().toLowerCase()).filter(Boolean) : null;
      if (verb.toLowerCase() === "revoke") {
        if (names) names.forEach((c) => cols.delete(c));
        else cols.clear(); // table-wide revoke
      } else if (names) {
        names.forEach((c) => cols.add(c));
      }
    }
  }
  return cols;
}

/** Column names in every `.from("profiles").update({ ... })` call of the given source file. */
function updatedColumns(path: string): string[] {
  const src = read(path);
  const out: string[] = [];
  for (const m of src.matchAll(/\.from\("profiles"\)\s*\.update\(\{([\s\S]*?)\}\)/g)) {
    const body = m[1].trim();
    const shorthand = /^[a-z_]+$/.exec(body); // update({ handle })
    if (shorthand) out.push(shorthand[0]);
    else for (const k of body.matchAll(/([a-z_]+)\s*:/g)) out.push(k[1]); // update({ display_name: … })
  }
  return out;
}

test("every profiles column the client updates is granted to authenticated", () => {
  const granted = grantedUpdateColumns();
  const sent = [...updatedColumns("src/services/profile.ts"), ...updatedColumns("src/services/community.ts")];
  assert.ok(sent.includes("display_name") && sent.includes("preferred_lanes"), `parsed: ${sent.join(", ")}`);
  for (const c of new Set(sent)) assert.ok(granted.has(c), `client updates profiles.${c} but authenticated has no UPDATE grant on it`);
});

test("protected profile columns stay non-updatable for authenticated", () => {
  const granted = grantedUpdateColumns();
  for (const c of ["avatar_url", "account_status", "verified_category", "verified_rank", "verified_rank_expires_at", "verified_openid", "rank_code", "contact"]) {
    assert.equal(granted.has(c), false, `${c} must not be directly updatable`);
  }
});
