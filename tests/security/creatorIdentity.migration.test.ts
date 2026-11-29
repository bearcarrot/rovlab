import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
// SQL without full-line comments or blank lines, so a header note never counts as a change.
const body = (sql: string) =>
  sql
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.trim().startsWith("--"))
    .join("\n")
    .trim();

const OLD = "../../supabase/migrations/20261109_community_creator_identity.sql";
const NEW = "../../supabase/migrations/20261128120000_community_creator_identity_apply.sql";

test("creator identity re-issue matches the reviewed SQL and reloads the schema", () => {
  const oldSql = read(OLD);
  const newSql = read(NEW);
  assert.equal(body(newSql), `${body(oldSql)}\nnotify pgrst, 'reload schema';`);
});

test("the never-applied 20261109 file is marked superseded so nobody applies it after the supporter migration", () => {
  assert.match(read(OLD), /^-- SUPERSEDED: never applied in production\. Re-issued as 20261128120000_community_creator_identity_apply\.sql\. Do not apply this file\./);
});
