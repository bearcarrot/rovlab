import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/security/vercelConfig.test.ts
// Vercel rejects the whole deployment (preview and production) when vercel.json fails its schema.
const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as { ignoreCommand: string };

test("ignoreCommand fits Vercel's 256-character limit", () => {
  assert.ok(vercel.ignoreCommand.length <= 256, `ignoreCommand is ${vercel.ignoreCommand.length} characters`);
});

test("ignoreCommand still builds when there is no previous deploy and skips only non-web folders", () => {
  assert.match(vercel.ignoreCommand, /else exit 1; fi$/);
  for (const path of ["tests", "docs", "android", ".github", "*.md"]) {
    assert.ok(vercel.ignoreCommand.includes(`':!${path}'`), path);
  }
  for (const path of ["src", "public", "api", "supabase"]) {
    assert.ok(!vercel.ignoreCommand.includes(`':!${path}'`), `${path} changes must deploy`);
  }
});
