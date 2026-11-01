import { test } from "node:test";
import assert from "node:assert/strict";
import { aiMinMatches, countFutureRestricted, isBackwards } from "../../src/features/draft/aiPlan.ts";
import { createSeries, isGlobalRuleActive, type DraftSeries } from "../../src/features/draft/series.ts";

// Run: node --experimental-strip-types --test tests/draft/aiPlan.test.ts
const future = (s: DraftSeries, game: number) => countFutureRestricted((g) => isGlobalRuleActive(s, g), game, s.games.length);

test("futureRestricted follows isGlobalRuleActive: single / bo3 / Global BP off", () => {
  assert.equal(future(createSeries("single"), 1), 0);
  const bo3 = createSeries("bo3");
  assert.equal(future(bo3, 1), 2);
  assert.equal(future(bo3, 2), 1);
  assert.equal(future(bo3, 3), 0);
  assert.equal(future(createSeries("bo5", { globalBanPick: false }), 1), 0);
});

test("Game 7: normal resets the pool, global restricts, ultimate has no behaviour (same as normal)", () => {
  const normal = createSeries("bo7", { game7Rule: "normal" });
  const global = createSeries("bo7", { game7Rule: "global" });
  const ultimate = createSeries("bo7", { game7Rule: "ultimate" });
  assert.equal(future(normal, 1), 5); // games 2..6
  assert.equal(future(normal, 6), 0); // game 7 is unrestricted
  assert.equal(future(global, 1), 6); // games 2..7
  assert.equal(future(global, 6), 1);
  assert.equal(future(ultimate, 1), 5);
  assert.equal(future(ultimate, 6), 0);
});

test("Pro never shrinks by sample size; All / Commander+ use the floor", () => {
  assert.equal(aiMinMatches("pro"), 0);
  assert.equal(aiMinMatches("all"), 100);
  assert.equal(aiMinMatches("high"), 100);
});

test("isBackwards: undo / reset inside a game is backwards; forward, redo, first render and game switch are not", () => {
  assert.equal(isBackwards(null, { game: 1, count: 3 }), false);
  assert.equal(isBackwards({ game: 1, count: 3 }, { game: 1, count: 2 }), true); // undo
  assert.equal(isBackwards({ game: 1, count: 3 }, { game: 1, count: 3 }), false); // same state
  assert.equal(isBackwards({ game: 1, count: 3 }, { game: 1, count: 4 }), false); // forward / redo
  assert.equal(isBackwards({ game: 2, count: 9 }, { game: 1, count: 2 }), false); // switched game tab
});
