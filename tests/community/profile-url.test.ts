import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeProfileHandle, profilePathForHandle } from "../../src/lib/profileUrl.ts";

test("normalizes plain and @-prefixed handles", () => {
  assert.equal(normalizeProfileHandle("hamody"), "hamody");
  assert.equal(normalizeProfileHandle("@hamody"), "hamody");
});

test("rejects empty, malformed, and out-of-range handles", () => {
  for (const value of ["", "@", "ab", "a".repeat(21), "bad-name", "@bad.name", "@@hamody"]) {
    assert.equal(normalizeProfileHandle(value), null, value);
  }
});

test("builds one canonical TikTok-style profile URL", () => {
  assert.equal(profilePathForHandle("hamody"), "/@hamody");
  assert.equal(profilePathForHandle("@hamody"), "/@hamody");
  assert.equal(profilePathForHandle(null), null);
});
