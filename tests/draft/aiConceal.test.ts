import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, concealmentTerm, countAssignments, type AiContext, type AiDeps } from "../../src/features/draft/ai.ts";

// Run: node --experimental-strip-types --test tests/draft/aiConceal.test.ts
// Early-pick role concealment: pure tests with a stub scorer (same style as ai.test.ts).

type H = any;
const mk = (slug: string, lanes: string[]): H => ({
  id: slug, slug, name: slug, nameTh: slug, role: "fighter", lane: lanes[0], roles: ["fighter"], lanes, difficulty: "easy", icon: "",
  stat: { patch: "p", rankTier: "all", winRate: 50, pickRate: 10, banRate: 0, tier: "B", matches: 500, hasStats: true },
});
const lanesOf = (h: H) => h.lanes;
const scorer = (pts: Record<string, number> = {}): AiDeps["recommend"] => (team, pool, c) => {
  const taken = new Set([...team, ...c.enemyTeam].filter(Boolean).map((h: H) => h.slug));
  return pool.filter((h) => !taken.has(h.slug)).map((h) => ({ hero: h, score: pts[h.slug] ?? 0 })).sort((a, b) => b.score - a.score).slice(0, c.limit);
};
const deps = (pts: Record<string, number> = {}): AiDeps => ({ recommend: scorer(pts), lanesOf });
const pick = (o: Partial<AiContext>): AiContext => ({ kind: "pick", phase: 2, me: [], foe: [], pool: [], foePool: [], depth: 1, ...o });

// full lane lists (the data the app takes from heroLanes())
const toro = () => mk("toro", ["slayer", "roaming"]);
const thane = () => mk("thane", ["roaming"]);
const flex = () => mk("flex", ["roaming", "jungle"]); // a multi-lane hero that keeps Toro's options open

test("Toro (Slayer/Roaming) + Thane (Roaming): the assignment is unique and is penalised early", () => {
  assert.equal(countAssignments([toro().lanes, thane().lanes]), 1);
  assert.ok(concealmentTerm([toro().lanes, thane().lanes]) < 0);
});

test("a flexible partner that keeps several valid assignments scores better than the revealing one", () => {
  assert.equal(countAssignments([toro().lanes, flex().lanes]), 3);
  assert.ok(concealmentTerm([toro().lanes, flex().lanes]) > 0);
  assert.ok(concealmentTerm([toro().lanes, flex().lanes]) > concealmentTerm([toro().lanes, thane().lanes]));
});

test("decide: with equal strength the AI hides the lane plan (picks the flexible hero, not Thane)", () => {
  const d = decide(pick({ me: [toro()], pool: [thane(), flex()] }), deps({ thane: 3, flex: 3 }))!;
  assert.equal(d.slug, "flex");
});

test("decide: overlapping primary roles are still selectable when the full lanes keep flexibility", () => {
  const twin = mk("twin", ["roaming", "slayer"]); // same two lanes as Toro: two ways to assign them
  assert.equal(countAssignments([toro().lanes, twin.lanes]), 2);
  const d = decide(pick({ me: [toro()], pool: [thane(), twin] }), deps({ thane: 3, twin: 3 }))!;
  assert.equal(d.slug, "twin");
});

test("decide: a clearly stronger hero is not rejected just because it reveals the plan", () => {
  const d = decide(pick({ me: [toro()], pool: [thane(), flex()] }), deps({ thane: 5, flex: 3 }))!;
  assert.equal(d.slug, "thane");
});

test("decide: the effect is bounded (a modest strength edge outweighs it)", () => {
  // flex bonus .476 vs thane penalty .225 => about 0.7 points of swing at most
  const d = decide(pick({ me: [toro()], pool: [thane(), flex()] }), deps({ thane: 3.9, flex: 3 }))!;
  assert.equal(d.slug, "thane");
});

test("invalid lane assignments are not flexibility", () => {
  assert.equal(countAssignments([["slayer"], ["slayer"]] as any), 0);
  assert.equal(concealmentTerm([["slayer"], ["slayer"]] as any), 0); // collision: no bonus (the lane-collision penalty applies elsewhere)
  assert.equal(concealmentTerm([["slayer"], ["slayer"], ["mid", "jungle"]] as any), 0);
  // and decide still avoids the collision even when the colliding hero is stronger
  const me = [mk("a", ["slayer"])];
  const d = decide(pick({ me, pool: [mk("dup", ["slayer"]), mk("other", ["jungle"])] }), deps({ dup: 4, other: 3 }))!;
  assert.equal(d.slug, "other");
});

test("concealment fades as the team fills and is off for a complete team", () => {
  const f = (n: number) => {
    const base = [["slayer", "jungle"], ["slayer", "jungle"], ["mid"], ["abyssal"], ["roaming"]];
    return concealmentTerm(base.slice(0, n) as any);
  };
  assert.ok(Math.abs(f(2) - 0.3) < 1e-9); // two ways, weight 3/4
  assert.ok(Math.abs(f(4) - 0.1) < 1e-9); // two ways, weight 1/4
  assert.equal(f(5), 0);
  assert.equal(concealmentTerm([]), 0);
  assert.ok(f(2) > f(4));
});

test("later picks (phase 4) complete the composition instead of hiding it", () => {
  const me = [mk("a", ["slayer"]), mk("b", ["jungle"]), mk("c", ["mid"])];
  // the stronger hero duplicates a lane; the weaker one completes the team
  const d = decide(pick({ phase: 4, me, pool: [mk("dup", ["slayer"]), mk("abyssal", ["abyssal"])] }), deps({ dup: 5, abyssal: 3 }))!;
  assert.equal(d.slug, "abyssal");
  // no concealment bonus in phase 4: with the flexible and the single-lane hero close in strength, strength decides
  const me2 = [mk("m1", ["mid"]), mk("m2", ["abyssal"])];
  const d2 = decide(pick({ phase: 4, me: me2, pool: [mk("flex2", ["jungle", "slayer"]), mk("single", ["slayer"])] }), deps({ flex2: 3, single: 3.1 }))!;
  assert.equal(d2.slug, "single");
});

test("term is bounded to [-0.3, 0.8] and deterministic", () => {
  const LANES = ["slayer", "jungle", "mid", "abyssal", "roaming"];
  let s = 11;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let i = 0; i < 300; i++) {
    const size = 1 + Math.floor(r() * 5);
    const team = Array.from({ length: size }, () => {
      const a = LANES[Math.floor(r() * 5)];
      const b = LANES[Math.floor(r() * 5)];
      return a === b ? [a] : [a, b];
    });
    const v = concealmentTerm(team as any);
    assert.ok(v >= -0.3 - 1e-9 && v <= 0.8 + 1e-9, `v=${v}`);
    assert.equal(v, concealmentTerm(team as any));
  }
});
