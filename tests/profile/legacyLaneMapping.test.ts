import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyRolesToLanes } from "../../src/features/profile/legacyLaneMapping.ts";

test("legacy roles map to the closest equivalent lane", () => {
  assert.deepEqual(legacyRolesToLanes(["assassin", "fighter", "mage", "carry", "support", "tank"]), ["slayer", "jungle", "mid", "abyssal", "roaming"]);
});

test("legacy role mapping is case-insensitive, deduplicated and ignores unknown values", () => {
  assert.deepEqual(legacyRolesToLanes(["TANK", "support", "unknown", "Assassin", "assassin"]), ["jungle", "roaming"]);
});

test("empty or missing legacy roles produce an empty lane list", () => {
  assert.deepEqual(legacyRolesToLanes([]), []);
  assert.deepEqual(legacyRolesToLanes(null), []);
});
