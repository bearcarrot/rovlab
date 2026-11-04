import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, type AiContext, type AiDeps } from "../../src/features/draft/ai.ts";

type H = AiContext["pool"][number];
const hero = (slug: string, ban: number, pick: number): H =>
  ({ slug, id: slug, nameTh: slug, role: "x", stat: { hasStats: true, banRate: ban, pickRate: pick, winRate: 50, tier: "A", matches: 5000, patch: "p" } }) as unknown as H;
const lanesOf = () => ["slayer"] as never;
const none: AiDeps["recommend"] = () => [];

test("ban phase 1: pick rate separates heroes whose ban rates are tied", () => {
  const foePool = [hero("a", 30, 1), hero("b", 29.8, 20), hero("c", 5, 2)];
  const d = decide({ kind: "ban", phase: 1, me: [], foe: [], pool: [], foePool }, { recommend: none, lanesOf });
  assert.equal(d?.slug, "b"); // without the pick-rate term the tie falls to slug order ("a")
  assert.ok(d?.reason.includes("อัตราเลือก"));
});

test("ban threat excludes the meta bonus already inside the score (no double counting)", () => {
  const x = hero("x", 10, 5);
  const y = hero("y", 10, 5);
  const recommend: AiDeps["recommend"] = () => [
    { hero: x, score: 5, metaBonus: 5 },
    { hero: y, score: 3, metaBonus: 0 },
  ];
  const d = decide({ kind: "ban", phase: 1, me: [], foe: [], pool: [], foePool: [x, y] }, { recommend, lanesOf });
  assert.equal(d?.slug, "y");
});

test("a banned hero is never picked: the legal pool decides", () => {
  const banned = hero("x", 60, 30);
  const y = hero("y", 1, 1);
  const recommend: AiDeps["recommend"] = (_t, pool) => pool.map((h) => ({ hero: h, score: 1 }));
  const d = decide({ kind: "pick", phase: 4, me: [], foe: [], pool: [y], foePool: [y], depth: 1 }, { recommend, lanesOf });
  assert.notEqual(d?.slug, banned.slug);
  assert.equal(d?.slug, "y");
});

test("denial: secure a contested hero the foe would take, unless the foe does not pick before us", () => {
  const x = hero("x", 30, 20);
  const y = hero("y", 1, 1);
  const P = [x, y];
  const F = [x, y];
  const recommend: AiDeps["recommend"] = (_t, pool) =>
    pool === F
      ? [{ hero: x, score: 4 }, { hero: y, score: 0 }]
      : [{ hero: x, score: 5 }, { hero: y, score: 5.1 }];
  const ctx = { kind: "pick", phase: 4, me: [], foe: [], pool: P, foePool: F, depth: 1 } as const;
  assert.equal(decide({ ...ctx, me: [], foe: [] }, { recommend, lanesOf })?.slug, "x");
  assert.equal(decide({ ...ctx, me: [], foe: [], foePicksBeforeMe: 0 }, { recommend, lanesOf })?.slug, "y");
});
