import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMetaScorer, type MetaStat } from "../../src/features/draft/metaPriority.ts";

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

test("high pick rate with low ban rate still has demand", () => {
  assert.ok(score(pool[1]).demand > score(pool[3]).demand);
  assert.ok(score(pool[1]).demand > 0.4);
});

test("missing stats and all-zero rows score 0, never NaN", () => {
  assert.deepEqual(score(undefined), { demand: 0, strength: 0, priority: 0 });
  assert.deepEqual(score({}), { demand: 0, strength: 0, priority: 0 });
  assert.equal(score(pool[4]).priority, 0);
  assert.equal(score({ banRate: NaN, pickRate: Infinity }).demand, 0);
});

test("small samples are shrunk, outliers stay bounded", () => {
  assert.ok(score({ ...pool[0], matches: 10 }).priority < score(pool[0]).priority);
  const huge = score({ banRate: 9999, pickRate: 9999, winRate: 9999, tier: "S+", matches: 1e9 });
  assert.ok(huge.priority <= 1);
});

test("is deterministic", () => {
  assert.deepEqual(score(pool[0]), buildMetaScorer(pool)(pool[0]));
});
