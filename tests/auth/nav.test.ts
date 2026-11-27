import { test } from "node:test";
import assert from "node:assert/strict";
import { hasCompletedProfile, safeNext } from "../../src/features/auth/nav.ts";

test("first-login profile readiness uses the required display-name minimum only", () => {
  assert.equal(hasCompletedProfile({ displayName: "RoV Player" }), true);
  assert.equal(hasCompletedProfile({ displayName: "  XY  " }), true);
  assert.equal(hasCompletedProfile({ displayName: " " }), false);
  assert.equal(hasCompletedProfile({ displayName: "A" }), false);
  assert.equal(hasCompletedProfile({ displayName: "ผู้เล่นa1b2" }), false);
  assert.equal(hasCompletedProfile({ displayName: "ผู้เล่น" }), false);
  assert.equal(hasCompletedProfile(null), false);
});

test("return paths remain internal and avoid auth redirect loops", () => {
  assert.equal(safeNext("/matches?tab=mine"), "/matches?tab=mine");
  assert.equal(safeNext("//evil.example/path"), null);
  assert.equal(safeNext("https://evil.example"), null);
  assert.equal(safeNext("/login?next=/admin"), null);
  assert.equal(safeNext("/\t/evil.example"), null);
  assert.equal(safeNext("/\n/evil.example"), null);
  assert.equal(safeNext("/a\\b"), null);
});
