import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHeroItemStats } from "../../src/features/build/itemUsage.ts";

// Run: node --experimental-strip-types --test tests/build/itemUsage.test.ts  (Node >= 22.6, no extra deps)
const item = (slug: string, matches: number, players: number, over: Record<string, unknown> = {}) => ({ item_id: `id-${slug}`, slug, matches, players, wins: 0, pick_rate: 0, slots: { "1": matches }, ...over });
const ok = (items: unknown[], over: Record<string, unknown> = {}) => ({ eligible: 200, users: 12, wins: 100, suppressed: false, items, ...over });

test("pick rate = distinct players / distinct users, recomputed (6 of 12 = 50%)", () => {
  const r = parseHeroItemStats(ok([item("a", 120, 6, { pick_rate: 99 })]));
  assert.equal(r.items[0].pickRate, 50);
  assert.equal(r.items[0].players, 6);
  assert.equal(r.eligible, 200);
  assert.equal(r.suppressed, false);
});

test("sorted by distinct players, one decimal", () => {
  const r = parseHeroItemStats(ok([item("a", 100, 3), item("b", 77, 7), item("c", 1, 1)], { eligible: 300 }));
  assert.deepEqual(r.items.map((i) => i.slug), ["b", "a", "c"]);
  assert.equal(r.items[0].pickRate, 58.3);
});

test("suppressed / empty / malformed never render as statistics", () => {
  for (const raw of [null, undefined, "x", {}, { eligible: 5, users: 1, suppressed: true, items: [] }, ok([item("a", 1, 1)], { suppressed: true }), ok([item("a", 1, 1)], { eligible: 0 }), ok("nope" as never)]) {
    const r = parseHeroItemStats(raw);
    assert.equal(r.suppressed, true);
    assert.deepEqual(r.items, []);
  }
});

test("impossible or broken rows are dropped, good rows kept", () => {
  const r = parseHeroItemStats(ok([item("a", 201, 4), item("b", -1, 1), { slug: "c", matches: 5, players: 1 }, item("d", 50, 4), item("e", 2, 13)]));
  assert.deepEqual(r.items.map((i) => i.slug), ["d"]);
});

test("slot distribution keeps only slots 1-6", () => {
  const r = parseHeroItemStats(ok([item("a", 10, 3, { slots: { "1": 4, "6": 6, "7": 9, x: 1 } })]));
  assert.deepEqual(r.items[0].slots, { 1: 4, 6: 6 });
});

test("repeat match observations do not increase a player's contribution to the rate", () => {
  const r = parseHeroItemStats(ok([item("repeat", 48, 2)], { eligible: 80, users: 10 }));
  assert.equal(r.items[0].matches, 48);
  assert.equal(r.items[0].players, 2);
  assert.equal(r.items[0].pickRate, 20);
});
