import { test } from "node:test";
import assert from "node:assert/strict";
import { canAssignDistinctLanes } from "../../src/features/combo/laneCompatibility.ts";

test("rejects combos whose heroes can only occupy the same lane", () => {
  assert.equal(canAssignDistinctLanes([["abyssal"], ["abyssal"], ["abyssal"]]), false);
});

test("allows flex heroes when a distinct lane assignment exists", () => {
  assert.equal(canAssignDistinctLanes([["jungle", "mid"], ["mid"], ["abyssal"]]), true);
});

test("does not mistake a flexible overlap for a collision", () => {
  assert.equal(canAssignDistinctLanes([["roaming", "slayer"], ["roaming"]]), true);
});

test("treats missing lane metadata as unknown rather than invalid", () => {
  assert.equal(canAssignDistinctLanes([["roaming"], []]), true);
});

test("empty and single-hero inputs are valid", () => {
  assert.equal(canAssignDistinctLanes([]), true);
  assert.equal(canAssignDistinctLanes([["abyssal"]]), true);
});
