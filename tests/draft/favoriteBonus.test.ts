import { test } from "node:test";
import assert from "node:assert/strict";
import { FAVORITE_PICK_POINTS, favoritePickBonus } from "../../src/features/draft/favoriteBonus.ts";

test("favorite heroes receive a small bounded comfort bonus", () => {
  assert.equal(favoritePickBonus(true), 1.25);
  assert.equal(favoritePickBonus(true), FAVORITE_PICK_POINTS);
});

test("non-favorites and missing favorite state do not change scores", () => {
  assert.equal(favoritePickBonus(false), 0);
});
