import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

// Run: node --experimental-strip-types --test tests/draft/aiReal.test.ts
// REAL code path: analyzeTeam.ts (recommendPicks), ai.ts, competitive.ts and series.ts are loaded through Vite's SSR loader
// (vite is already a devDependency; the plain test runner cannot resolve the app's extensionless / "@/" imports).

type H = any;
let server: any;
let A: any; // analyzeTeam
let AI: any; // ai
let S: any; // series
let C: any; // competitive

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
  A = await server.ssrLoadModule("/src/features/draft/analyzeTeam.ts");
  AI = await server.ssrLoadModule("/src/features/draft/ai.ts");
  S = await server.ssrLoadModule("/src/features/draft/series.ts");
  C = await server.ssrLoadModule("/src/features/draft/competitive.ts");
});
after(async () => {
  await server?.close();
});

const LANES = ["slayer", "jungle", "mid", "abyssal", "roaming"];
const mk = (slug: string, o: { lanes?: string[]; tier?: string; banRate?: number; pickRate?: number } = {}): H => ({
  id: slug, slug, name: slug, nameTh: slug, role: "fighter", lane: (o.lanes ?? ["slayer"])[0], roles: ["fighter"],
  lanes: o.lanes ?? ["slayer"], difficulty: "easy", icon: "",
  stat: { patch: "p", rankTier: "all", winRate: 50, pickRate: o.pickRate ?? 10, banRate: o.banRate ?? 0, tier: o.tier ?? "B", matches: 500, hasStats: true },
});
const counter = (victimId: string, counterId: string, strength: string) => ({ victimId, counterId, strength, reason: "", laneTip: "" });
const rels = (counters: any[] = [], synergies: any[] = []) => ({ counters, synergies });
const scoreOf = (recs: any[], slug: string): number => recs.find((r) => r.hero.slug === slug).score;

// ---------- Pick evaluation (real recommendPicks) ----------

test("counter advantage: stronger counter level scores higher, in exact steps of 1 (3 / 2 / 1)", () => {
  const enemy = mk("enemy");
  const [b, g, s, n] = [mk("best"), mk("good"), mk("sit"), mk("neutral")];
  const relations = rels([counter("enemy", "best", "best"), counter("enemy", "good", "good"), counter("enemy", "sit", "situational")]);
  const r = A.recommendPicks([], [b, g, s, n], { enemyTeam: [enemy], relations, limit: 10 });
  assert.equal(scoreOf(r, "best") - scoreOf(r, "good"), 1);
  assert.equal(scoreOf(r, "good") - scoreOf(r, "sit"), 1);
  assert.ok(scoreOf(r, "sit") > scoreOf(r, "neutral"));
});

test("counter exposure: a hero the enemy pick counters is penalised by the same 3 / 2 / 1 steps", () => {
  const enemy = mk("enemy");
  const victims = [mk("vBest"), mk("vGood"), mk("vSit"), mk("neutral")];
  const relations = rels([counter("vBest", "enemy", "best"), counter("vGood", "enemy", "good"), counter("vSit", "enemy", "situational")]);
  const r = A.recommendPicks([], victims, { enemyTeam: [enemy], relations, limit: 10 });
  assert.equal(scoreOf(r, "neutral") - scoreOf(r, "vBest"), 3);
  assert.equal(scoreOf(r, "neutral") - scoreOf(r, "vGood"), 2);
  assert.equal(scoreOf(r, "neutral") - scoreOf(r, "vSit"), 1);
  assert.ok(r.find((x: any) => x.hero.slug === "vBest").warnings.length > 0);
});

test("counter exposure is not a hard exclusion and is capped like the advantage (cap 5)", () => {
  const e1 = mk("e1");
  const e2 = mk("e2");
  const e3 = mk("e3");
  const v = mk("v");
  const n = mk("neutral");
  const relations = rels([counter("v", "e1", "best"), counter("v", "e2", "best"), counter("v", "e3", "best")]); // 9 raw points
  const r = A.recommendPicks([], [v, n], { enemyTeam: [e1, e2, e3], relations, limit: 10 });
  assert.ok(r.some((x: any) => x.hero.slug === "v")); // still recommendable
  assert.equal(scoreOf(r, "neutral") - scoreOf(r, "v"), 5);
});

test("direction: the counter row is victim > counter (a hero that counters the enemy is rewarded, not penalised)", () => {
  const relations = rels([counter("enemy", "hero", "best")]); // hero counters enemy
  const asMine = A.recommendPicks([], [mk("hero"), mk("neutral")], { enemyTeam: [mk("enemy")], relations, limit: 5 });
  assert.ok(scoreOf(asMine, "hero") > scoreOf(asMine, "neutral"));
  const flipped = A.recommendPicks([], [mk("hero"), mk("neutral")], { enemyTeam: [mk("enemy")], relations: rels([counter("hero", "enemy", "best")]), limit: 5 });
  assert.ok(scoreOf(flipped, "hero") < scoreOf(flipped, "neutral"));
});

test("future counter risk: only counters the enemy can STILL legally pick count, scaled by level", () => {
  const e0 = mk("e0"); // unrelated enemy pick so we are not in First Pick mode
  const v = mk("v");
  const f = mk("f");
  const relations = rels([counter("v", "f", "best")]);
  const base = A.recommendPicks([], [v], { enemyTeam: [e0], relations, limit: 1 })[0].score;
  const withPool = A.recommendPicks([], [v], { enemyTeam: [e0], relations, limit: 1, opponentPool: [f] })[0].score;
  const withoutThatCounter = A.recommendPicks([], [v], { enemyTeam: [e0], relations, limit: 1, opponentPool: [mk("other")] })[0].score;
  assert.ok(Math.abs(base - withPool - 0.3) < 1e-9, `penalty=${base - withPool}`);
  assert.equal(withoutThatCounter, base); // counter f is banned / taken / restricted: no risk
  const sit = A.recommendPicks([], [v], { enemyTeam: [e0], relations: rels([counter("v", "f", "situational")]), limit: 1, opponentPool: [f] })[0].score;
  assert.ok(base - sit < base - withPool && base - sit > 0);
});

test("future counter risk: no double counting with a counter that is already picked, none when the enemy team is full", () => {
  const f = mk("f");
  const v = mk("v");
  const relations = rels([counter("v", "f", "best")]);
  // f is already on the enemy team: the 'exposure' step handles it; f must not be counted again through the pool
  const picked = A.recommendPicks([], [v], { enemyTeam: [f], relations, limit: 1 })[0].score;
  const pickedWithPool = A.recommendPicks([], [v], { enemyTeam: [f], relations, limit: 1, opponentPool: [f] })[0].score;
  assert.equal(picked, pickedWithPool);
  const full = [mk("e1"), mk("e2"), mk("e3"), mk("e4"), mk("e5")];
  const a = A.recommendPicks([], [v], { enemyTeam: full, relations, limit: 1 })[0].score;
  const b = A.recommendPicks([], [v], { enemyTeam: full, relations, limit: 1, opponentPool: [f] })[0].score;
  assert.equal(a, b);
});

test("missing counter / synergy data does not throw and keeps flat scores", () => {
  const r = A.recommendPicks([], [mk("a"), mk("b")], { enemyTeam: [mk("e")], limit: 5, opponentPool: [mk("c")] });
  assert.equal(r.length, 2);
  assert.ok(r.every((x: any) => Number.isFinite(x.score)));
  assert.equal(scoreOf(r, "a"), scoreOf(r, "b"));
});

test("strong team synergy still wins despite a situational exposure", () => {
  const enemy = mk("enemy");
  const relations = rels(
    [counter("combo", "enemy", "situational")], // -1
    [{ heroId: "combo", partnerId: "mate1", reason: "" }, { heroId: "combo", partnerId: "mate2", reason: "" }] // +3
  );
  const r = A.recommendPicks([mk("mate1"), mk("mate2")], [mk("combo"), mk("plain")], { enemyTeam: [enemy], relations, limit: 5 });
  assert.ok(scoreOf(r, "combo") > scoreOf(r, "plain") + 1);
});

test("relation index is built once per relations object (cache) and rebuilt for a new object", () => {
  const relations = rels([counter("a", "b", "best")]);
  assert.strictEqual(A.indexRelations(relations), A.indexRelations(relations));
  assert.notStrictEqual(A.indexRelations(relations), A.indexRelations(rels([counter("a", "b", "best")])));
  assert.strictEqual(A.indexRelations(undefined), A.indexRelations(undefined));
  assert.deepEqual(A.indexRelations(relations).countersOf.get("a"), [{ counterId: "b", strength: "best" }]);
});

// ---------- Draft flow with the REAL turn order, rules and scorer ----------

function fixture(n: number) {
  const heroes: H[] = Array.from({ length: n }, (_, i) =>
    mk(`h${i}`, { lanes: i % 3 === 0 ? [LANES[i % 5], LANES[(i + 1) % 5]] : [LANES[i % 5]], tier: ["S+", "S", "A", "B", "C"][i % 5], banRate: (i * 7) % 40, pickRate: (i * 3) % 25 })
  );
  const counters: any[] = [];
  const synergies: any[] = [];
  for (let i = 0; i < n; i++) {
    for (const k of [1, 5, 11]) counters.push(counter(`h${i}`, `h${(i + k) % n}`, ["best", "good", "situational"][(i + k) % 3]));
    synergies.push({ heroId: `h${i}`, partnerId: `h${(i + 2) % n}`, reason: "" });
  }
  return { heroes, relations: rels(counters, synergies) };
}

function runDraft(seriesFormat: string, first: "mine" | "enemy") {
  const { heroes, relations } = fixture(60);
  const series = S.createSeries(seriesFormat);
  const gameNumber = 1;
  const game = series.games[0];
  const bySlug = new Map(heroes.map((h) => [h.slug, h]));
  const rel = A.indexRelations(relations);
  const slots = (team: "mine" | "enemy") => game[team].picks.map((s: string | null) => (s ? bySlug.get(s) ?? null : null));
  const deps = {
    recommend: (team: H[], pool: H[], ctx: any) => A.recommendPicks(team, pool, { enemyTeam: ctx.enemyTeam, relations, limit: ctx.limit, opponentPool: ctx.opponentPool }),
    lanesOf: (h: H) => h.lanes,
    counterLevel: (v: H, c: H) => rel.counterOf.get(`${v.id}>${c.id}`)?.strength ?? null,
    hasSynergy: (a: H, b: H) => rel.synergy.has(`${a.id}|${b.id}`),
  };
  const log: string[] = [];
  const taken = new Set<string>();
  for (let step = 0; step < 60; step++) {
    const turn = C.getCurrentTurn(game, first, undefined);
    if (!turn) break;
    const pool = S.getAvailableHeroes({ heroes, series, gameNumber, team: "enemy" });
    const foePool = S.getAvailableHeroes({ heroes, series, gameNumber, team: "mine" });
    let slug: string;
    if (turn.team === "enemy") {
      const d = AI.decide(
        { kind: turn.kind, phase: turn.phase, me: slots("enemy"), foe: slots("mine"), pool, foePool, foeBans: game.mine.bans.map((s: string) => bySlug.get(s)!), futureRestricted: 0, minMatches: 100 },
        deps
      );
      assert.ok(d, `AI must decide on ${turn.kind} turn ${step}`);
      assert.equal(d.kind, turn.kind);
      assert.ok((turn.kind === "ban" ? foePool : pool).some((h: H) => h.slug === d.slug), `${d.slug} must be legal`);
      slug = d.slug;
    } else {
      slug = (turn.kind === "ban" ? foePool : foePool)[0].slug; // scripted user: first legal hero
    }
    assert.ok(!taken.has(slug), `${slug} is already used in this game`);
    taken.add(slug);
    if (turn.kind === "ban") game[turn.team].bans.push(slug);
    else game[turn.team].picks[game[turn.team].picks.findIndex((x: string | null) => x === null)] = slug;
    log.push(`${turn.team}:${turn.kind}:${turn.phase}`);
  }
  return { log, game };
}

for (const first of ["mine", "enemy"] as const) {
  test(`full single-game draft (first = ${first}): AI plays only legal turns, all 10 picks filled, 1-2-2-1 pick order`, () => {
    const { log, game } = runDraft("single", first);
    assert.equal(game.mine.picks.filter(Boolean).length, 5);
    assert.equal(game.enemy.picks.filter(Boolean).length, 5);
    const other = first === "mine" ? "enemy" : "mine";
    const phase2 = log.filter((l) => l.includes(":pick:2")).map((l) => l.split(":")[0]);
    assert.deepEqual(phase2, [first, other, other, first, first, other]); // 1-2-2-1 (+ the pair that closes the phase)
    const phase1 = log.filter((l) => l.includes(":ban:1")).length;
    assert.ok(phase1 > 0 && log.some((l) => l.includes(":ban:3")));
  });
}

// ---------- benchmark (informational numbers; assertions only on work, never on wall time) ----------

test("bench: real scoring + decision path on ~130 heroes (numbers printed, bounded work asserted)", () => {
  const { heroes, relations } = fixture(130);
  const rel = A.indexRelations(relations);
  let scorerCalls = 0;
  const deps = {
    recommend: (team: H[], pool: H[], ctx: any) => {
      scorerCalls++;
      return A.recommendPicks(team, pool, { enemyTeam: ctx.enemyTeam, relations, limit: ctx.limit, opponentPool: ctx.opponentPool });
    },
    lanesOf: (h: H) => h.lanes,
    counterLevel: (v: H, c: H) => rel.counterOf.get(`${v.id}>${c.id}`)?.strength ?? null,
    hasSynergy: (a: H, b: H) => rel.synergy.has(`${a.id}|${b.id}`),
  };
  const me = heroes.slice(0, 2);
  const foe = heroes.slice(2, 5);
  const pool = heroes.slice(5);
  const time = (label: string, fn: () => any) => {
    const t0 = performance.now();
    const out = fn();
    console.log(`  [bench] ${label}: ${(performance.now() - t0).toFixed(1)} ms`);
    return out;
  };
  time("recommendPicks x1 (130 heroes, cold relation index)", () => A.recommendPicks(me, pool, { enemyTeam: foe, relations: rels(relations.counters, relations.synergies), limit: pool.length, opponentPool: pool }));
  time("recommendPicks x1 (warm index)", () => A.recommendPicks(me, pool, { enemyTeam: foe, relations, limit: pool.length, opponentPool: pool }));
  scorerCalls = 0;
  const pick = time("decide pick, depth 2, beam 8", () => AI.decide({ kind: "pick", phase: 2, me, foe, pool, foePool: pool, futureRestricted: 2, minMatches: 100 }, deps));
  console.log(`  [bench] pick scorer calls: ${scorerCalls}`);
  assert.ok(pick.calls <= 2 + AI.DEFAULT_BEAM * (1 + AI.RESPONSES));
  scorerCalls = 0;
  const ban = time("decide ban phase 2 (intent)", () => AI.decide({ kind: "ban", phase: 3, me, foe, pool, foePool: pool, foeBans: heroes.slice(5, 8), minMatches: 100 }, deps));
  assert.equal(scorerCalls, 1); // a ban needs exactly one scorer call (threat)
  assert.ok(ban);
});
