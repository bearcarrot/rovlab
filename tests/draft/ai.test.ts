import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decide, laneMatching, countAssignments, DEFAULT_BEAM, RESPONSES,
  type AiContext, type AiDeps,
} from "../../src/features/draft/ai.ts";

// Run: node --experimental-strip-types --test tests/draft/ai.test.ts
// The engine is pure: the scorer (recommendPicks in production) is replaced by a tiny deterministic stub here.

type H = any;
type Opts = { lanes?: string[]; banRate?: number; hasStats?: boolean; winRate?: number; tier?: string; matches?: number };
const mk = (slug: string, o: Opts = {}): H => ({
  id: slug, slug, name: slug, nameTh: slug, role: "fighter", lane: (o.lanes ?? ["slayer"])[0], roles: ["fighter"],
  lanes: o.lanes ?? ["slayer"], difficulty: "easy", icon: "",
  stat: { patch: "p", rankTier: "all", winRate: o.winRate ?? 50, pickRate: 10, banRate: o.banRate ?? 0, tier: o.tier ?? "B", matches: o.matches ?? 500, hasStats: o.hasStats ?? true },
});
const lanesOf = (h: H) => h.lanes ?? [h.lane];
const scorer = (pts: Record<string, number> = {}): AiDeps["recommend"] => (team, pool, ctx) => {
  const taken = new Set([...team, ...ctx.enemyTeam].filter(Boolean).map((h: H) => h.slug));
  return pool.filter((h) => !taken.has(h.slug)).map((h) => ({ hero: h, score: pts[h.slug] ?? 0 })).sort((a, b) => b.score - a.score).slice(0, ctx.limit);
};
const deps = (pts: Record<string, number> = {}): AiDeps => ({ recommend: scorer(pts), lanesOf });
const ctx = (o: Partial<AiContext> & Pick<AiContext, "kind" | "phase">): AiContext => ({ me: [], foe: [], pool: [], foePool: [], ...o });

// ---------- ban phase 1 ----------

test("ban alternatives: returns up to three legal candidates with the current best first", () => {
  const foePool = [mk("a", { banRate: 10 }), mk("b", { banRate: 45 }), mk("c", { banRate: 30 }), mk("d", { banRate: 5 })];
  const d = decide(ctx({ kind: "ban", phase: 1, foePool, banAlternatives: 3 }), deps())!;
  assert.equal(d.slug, "b");
  assert.deepEqual(d.alternatives?.map((x) => x.slug), ["b", "c", "a"]);
  assert.ok(d.alternatives?.every((x) => foePool.some((h) => h.slug === x.slug)));
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps())?.alternatives, undefined);
});

test("ban 1: highest ban rate wins", () => {
  const foePool = [mk("a", { banRate: 10 }), mk("b", { banRate: 45 }), mk("c", { banRate: 30 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps())!.slug, "b");
});

test("ban 1: follows the selected bucket's stats (same heroes, different numbers, different ban)", () => {
  const all = [mk("a", { banRate: 10 }), mk("b", { banRate: 45 }), mk("c", { banRate: 30 })];
  const pro = [mk("a", { banRate: 70 }), mk("b", { banRate: 5 }), mk("c", { banRate: 30 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool: all }), deps())!.slug, "b");
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool: pro }), deps())!.slug, "a");
});

test("ban 1: missing stats are N/A, never a phantom ban rate; fallback is labelled", () => {
  const foePool = [mk("ghost", { hasStats: false, banRate: 99 }), mk("real", { banRate: 5 })];
  const d = decide(ctx({ kind: "ban", phase: 1, foePool }), deps())!;
  assert.equal(d.slug, "real");
  assert.match(d.reason, /อัตราแบน/);
  const only = decide(ctx({ kind: "ban", phase: 1, foePool: [mk("ghost", { hasStats: false })] }), deps())!;
  assert.match(only.reason, /ไม่มีสถิติ/);
});

test("ban 1: tiny samples are shrunk unless minMatches = 0 (Pro)", () => {
  const foePool = [mk("thin", { banRate: 40, matches: 10 }), mk("solid", { banRate: 8, matches: 500 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool, minMatches: 100 }), deps())!.slug, "solid");
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool, minMatches: 0 }), deps())!.slug, "thin");
});

test("ban: nothing legal -> null, and the choice is always inside foePool", () => {
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool: [] }), deps()), null);
  assert.equal(decide(ctx({ kind: "pick", phase: 2, pool: [] }), deps()), null);
  const foePool = [mk("x", { banRate: 1 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 3, foePool }), deps())!.slug, "x");
});

// ---------- ban phase 2 ----------

test("ban 2: targets the lane the user still needs, not just the popular hero", () => {
  const foe = [mk("f1", { lanes: ["slayer"] }), mk("f2", { lanes: ["jungle"] }), mk("f3", { lanes: ["mid"] }), mk("f4", { lanes: ["abyssal"] })];
  const popular = mk("popular", { lanes: ["slayer"], banRate: 20 });
  const onlyRoamer = mk("roamer", { lanes: ["roaming"], banRate: 5 });
  const d = decide(ctx({ kind: "ban", phase: 3, foe, foePool: [popular, onlyRoamer] }), deps())!;
  assert.equal(d.slug, "roamer");
});

test("ban 2: uses counters/synergy threat from the shared scorer", () => {
  const foePool = [mk("x", { banRate: 10 }), mk("y", { banRate: 10 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 3, foePool }), deps({ y: 4 }))!.slug, "y");
});

// ---------- picks: lanes / flex ----------

test("lane helpers", () => {
  assert.equal(laneMatching([["slayer", "jungle"], ["slayer"]] as any), 2);
  assert.equal(laneMatching([["slayer"], ["slayer"]] as any), 1);
  assert.equal(countAssignments([["slayer", "jungle"], ["slayer"]] as any), 1);
  assert.equal(countAssignments([["slayer"], ["slayer"]] as any), 0);
  assert.equal(countAssignments([["slayer", "jungle"], ["slayer", "jungle"]] as any), 2);
});

test("pick: avoids a lane collision when an equal-ish alternative covers a new lane", () => {
  const me = [mk("a", { lanes: ["slayer"] })];
  const pool = [mk("b", { lanes: ["slayer"] }), mk("c", { lanes: ["jungle"] })];
  for (const depth of [1, 2]) {
    assert.equal(decide(ctx({ kind: "pick", phase: 2, me, pool, foePool: pool, depth }), deps({ b: 5, c: 3 }))!.slug, "c");
  }
});

test("pick: early picks prefer the flex hero when strength ties, but never over a clearly stronger hero", () => {
  const flex = mk("flex", { lanes: ["jungle", "slayer"] });
  const single = mk("single", { lanes: ["slayer"] });
  const pool = [single, flex];
  assert.equal(decide(ctx({ kind: "pick", phase: 2, pool, foePool: [], depth: 1 }), deps({ flex: 3, single: 3 }))!.slug, "flex");
  assert.equal(decide(ctx({ kind: "pick", phase: 2, pool, foePool: [], depth: 1 }), deps({ flex: 3, single: 4 }))!.slug, "single");
});

test("pick: flex bonus only applies to early picks (phase 2), not the last picks", () => {
  const flex = mk("flex", { lanes: ["jungle", "slayer"] });
  const single = mk("single", { lanes: ["slayer"] });
  const me = [mk("m1", { lanes: ["mid"] }), mk("m2", { lanes: ["abyssal"] })];
  const d = decide(ctx({ kind: "pick", phase: 4, me, pool: [single, flex], depth: 1 }), deps({ flex: 3, single: 3.1 }))!;
  assert.equal(d.slug, "single");
});

test("pick: denial breaks a tie, but a much stronger own pick wins", () => {
  // the user can only pick `deny` (our `mine` is restricted for them), so taking `deny` also removes their option
  const pool = [mk("mine", { lanes: ["mid"] }), mk("deny", { lanes: ["jungle"] })];
  const foePool = [pool[1]];
  assert.equal(decide(ctx({ kind: "pick", phase: 4, pool, foePool, depth: 1 }), deps({ mine: 3, deny: 3 }))!.slug, "deny");
  assert.equal(decide(ctx({ kind: "pick", phase: 4, pool, foePool, depth: 1 }), deps({ mine: 6, deny: 3 }))!.slug, "mine");
});

test("pick: missing counter/combo data (scorer returns flat scores) does not crash and stays legal", () => {
  const pool = [mk("a"), mk("b", { lanes: ["mid"] }), mk("c", { lanes: ["jungle"] })];
  const d = decide(ctx({ kind: "pick", phase: 2, pool, foePool: pool }), deps())!;
  assert.ok(pool.some((h) => h.slug === d.slug));
});

// ---------- Global BP resource management ----------

const gbpPool = () => [mk("S", { tier: "S+" }), mk("T", { tier: "A" })];

test("gbp: no future restriction (single, GBP off, last game) -> just take the strongest", () => {
  const pool = gbpPool();
  assert.equal(decide(ctx({ kind: "pick", phase: 2, pool, depth: 1, futureRestricted: 0 }), deps({ S: 3, T: 2.8 }))!.slug, "S");
});

test("gbp: restricted future games -> saves the star when a near-equal replacement exists", () => {
  const pool = gbpPool();
  assert.equal(decide(ctx({ kind: "pick", phase: 2, pool, depth: 1, futureRestricted: 4 }), deps({ S: 3, T: 2.8 }))!.slug, "T");
});

test("gbp: never sacrifices a clearly superior current matchup", () => {
  const pool = gbpPool();
  assert.equal(decide(ctx({ kind: "pick", phase: 2, pool, depth: 1, futureRestricted: 4 }), deps({ S: 6, T: 2.8 }))!.slug, "S");
});

test("gbp: bans carry no opportunity cost", () => {
  const foePool = [mk("S", { banRate: 40 }), mk("T", { banRate: 10 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool, futureRestricted: 4 }), deps())!.slug, "S");
});

// ---------- legality, determinism, bounded work ----------

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const LANES = ["slayer", "jungle", "mid", "abyssal", "roaming"];

function randomHeroes(n: number, r: () => number): H[] {
  return Array.from({ length: n }, (_, i) =>
    mk(`h${i}`, {
      lanes: r() < 0.3 ? [LANES[Math.floor(r() * 5)], LANES[Math.floor(r() * 5)]].filter((x, j, a) => a.indexOf(x) === j) : [LANES[Math.floor(r() * 5)]],
      banRate: r() < 0.1 ? 0 : r() * 60, hasStats: r() > 0.1, winRate: 44 + r() * 12, tier: ["S+", "S", "A", "B", "C"][Math.floor(r() * 5)], matches: Math.floor(r() * 800),
    })
  );
}

test("property: decisions are always legal and deterministic", () => {
  const r = lcg(7);
  for (let it = 0; it < 150; it++) {
    const all = randomHeroes(40, r);
    const shuffled = all.slice().sort(() => r() - 0.5);
    const me = shuffled.slice(0, Math.floor(r() * 4));
    const foe = shuffled.slice(4, 4 + Math.floor(r() * 4));
    const taken = new Set([...me, ...foe].map((h) => h.slug));
    const free = all.filter((h) => !taken.has(h.slug));
    // some free heroes are Global-BP restricted for one team
    const pool = free.filter(() => r() > 0.2);
    const foePool = free.filter(() => r() > 0.2);
    const pts: Record<string, number> = Object.fromEntries(all.map((h) => [h.slug, r() * 6]));
    const kind = r() < 0.5 ? "ban" : "pick";
    const phase = (kind === "ban" ? (r() < 0.5 ? 1 : 3) : (r() < 0.5 ? 2 : 4)) as 1 | 2 | 3 | 4;
    const c: AiContext = { kind, phase, me, foe, pool, foePool, futureRestricted: Math.floor(r() * 4), minMatches: r() < 0.5 ? 0 : 100 };
    const a = decide(c, deps(pts));
    const b = decide(c, deps(pts));
    assert.deepEqual(a, b);
    const legal = kind === "ban" ? foePool : pool;
    if (legal.length === 0) {
      assert.equal(a, null);
      continue;
    }
    assert.ok(a, "a legal hero exists so a decision must be made");
    assert.ok(legal.some((h) => h.slug === a!.slug), `${a!.slug} must come from the legal pool`);
    assert.ok(!taken.has(a!.slug), "never an already taken hero");
  }
});

test("bounded work: scorer calls stay within 2 + beam * (1 + replies) on a ~130 hero pool", () => {
  const r = lcg(3);
  const all = randomHeroes(130, r);
  const me = all.slice(0, 2);
  const foe = all.slice(2, 5);
  const pool = all.slice(5);
  const pts: Record<string, number> = Object.fromEntries(all.map((h) => [h.slug, r() * 6]));
  let n = 0;
  const counting: AiDeps = { lanesOf, recommend: (...a) => (n++, scorer(pts)(...a)) };
  const t0 = performance.now();
  const d = decide({ kind: "pick", phase: 2, me, foe, pool, foePool: pool }, counting)!;
  const ms = performance.now() - t0;
  assert.ok(d.calls <= 2 + DEFAULT_BEAM * (1 + RESPONSES), `calls=${d.calls}`);
  assert.equal(d.calls, n, "memoised: every counted call reached the scorer exactly once");
  const d1 = decide({ kind: "pick", phase: 2, me, foe, pool, foePool: pool, depth: 1 }, deps(pts))!;
  assert.ok(d1.calls <= 2);
  // timing is informational only: the real scorer (recommendPicks) must be profiled in the browser
  console.log(`  [bench] stub-scorer decision over ${pool.length} heroes: ${ms.toFixed(1)} ms, ${d.calls} scorer calls`);
});
