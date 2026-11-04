import { test } from "node:test";
import assert from "node:assert/strict";
import { META_PICK_POINTS, buildMetaScorer, metaPickBonus, type MetaStat } from "../../src/features/draft/metaPriority.ts";

const pool: MetaStat[] = [
  { banRate: 60, pickRate: 25, winRate: 53, tier: "S+", matches: 5000 },
  { banRate: 5, pickRate: 22, winRate: 51, tier: "A", matches: 5000 },
  { banRate: 40, pickRate: 3, winRate: 50, tier: "S", matches: 5000 },
  { banRate: 1, pickRate: 1, winRate: 47, tier: "C", matches: 5000 },
  { banRate: 0, pickRate: 0, winRate: 0, tier: null, matches: 5000 },
];
const score = buildMetaScorer(pool);

test("high ban + high pick outranks a single strong signal", () => {
  assert.ok(score(pool[0]).demand > score(pool[1]).demand);
  assert.ok(score(pool[0]).demand > score(pool[2]).demand);
});

test("high pick rate with low ban rate still earns a bonus", () => {
  assert.ok(score(pool[1]).demand > score(pool[3]).demand);
  assert.ok(metaPickBonus(score(pool[1])) > 0.5);
});

test("missing stats and all-zero rows score 0, never NaN", () => {
  assert.equal(metaPickBonus(score(undefined)), 0);
  assert.equal(score({}).demand, 0);
  assert.equal(score(pool[4]).demand, 0);
  assert.equal(score({ banRate: NaN, pickRate: Infinity }).demand, 0);
});

test("small samples are shrunk, unknown sample is trusted, outliers stay bounded", () => {
  assert.ok(metaPickBonus(score({ ...pool[0], matches: 10 })) < metaPickBonus(score(pool[0])));
  assert.equal(score({ ...pool[0], matches: 0 }).reliability, 1);
  const huge = score({ banRate: 9999, pickRate: 9999, matches: 1e9 });
  assert.ok(metaPickBonus(huge) <= META_PICK_POINTS);
});

test("is deterministic", () => {
  assert.deepEqual(score(pool[0]), buildMetaScorer(pool)(pool[0]));
});
