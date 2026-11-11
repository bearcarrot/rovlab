import { test } from "node:test";
import assert from "node:assert/strict";
import { aiMinMatches, countFutureRestricted, isBackwards } from "../../src/features/draft/aiPlan.ts";
import { createSeries, isGlobalRuleActive, type DraftSeries } from "../../src/features/draft/series.ts";

// Run: node --experimental-strip-types --test tests/draft/aiPlan.test.ts
const future = (s: DraftSeries, game: number) => countFutureRestricted((g) => isGlobalRuleActive(s, g), game, s.games.length);

test("futureRestricted follows the single Global BP switch and excludes each final game", () => {
  assert.equal(future(createSeries("single"), 1), 0);

  const bo3 = createSeries("bo3");
  assert.equal(future(bo3, 1), 1); // game 2 only; game 3 resets
  assert.equal(future(bo3, 2), 0);

  const bo5 = createSeries("bo5");
  assert.equal(future(bo5, 1), 3); // games 2..4; game 5 resets
  assert.equal(future(bo5, 4), 0);

  const bo7 = createSeries("bo7", { game7Rule: "global" });
  assert.equal(future(bo7, 1), 5); // games 2..6; game 7 resets even if legacy setting says global
  assert.equal(future(bo7, 6), 0);

  assert.equal(future(createSeries("bo5", { globalBanPick: false }), 1), 0);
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
