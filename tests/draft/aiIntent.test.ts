import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, predictIntent, laneMatching, type AiContext, type AiDeps, type CounterLevel } from "../../src/features/draft/ai.ts";

// Run: node --experimental-strip-types --test tests/draft/aiIntent.test.ts
// Pure tests with a stub scorer: Player Intent Prediction + Ban phase 1 / phase 3 (the "Ban Phase 2" of the product spec) decisions.

type H = any;
type Opts = { lanes?: string[]; banRate?: number; pickRate?: number; hasStats?: boolean };
const mk = (slug: string, o: Opts = {}): H => ({
  id: slug, slug, name: slug, nameTh: slug, role: "fighter", lane: (o.lanes ?? ["slayer"])[0], roles: ["fighter"],
  lanes: o.lanes ?? ["slayer"], difficulty: "easy", icon: "",
  stat: { patch: "p", rankTier: "all", winRate: 50, pickRate: o.pickRate ?? 10, banRate: o.banRate ?? 0, tier: "B", matches: 500, hasStats: o.hasStats ?? true },
});
const lanesOf = (h: H) => h.lanes ?? [h.lane];

// stub scorer: fixed points per slug (threat / strength), nothing else
const scorer = (pts: Record<string, number> = {}): AiDeps["recommend"] => (team, pool, c) => {
  const taken = new Set([...team, ...c.enemyTeam].filter(Boolean).map((h: H) => h.slug));
  return pool.filter((h) => !taken.has(h.slug)).map((h) => ({ hero: h, score: pts[h.slug] ?? 0 })).sort((a, b) => b.score - a.score).slice(0, c.limit);
};
// counters: [victim, counter, level] = `counter` counters `victim` (same direction as the app's `victimId>counterId` index)
const relData = (counters: [string, string, CounterLevel][] = [], synergy: [string, string][] = []) => ({
  counterLevel: (v: H, c: H): CounterLevel | null => counters.find(([a, b]) => a === v.slug && b === c.slug)?.[2] ?? null,
  hasSynergy: (a: H, b: H) => synergy.some(([x, y]) => (x === a.slug && y === b.slug) || (x === b.slug && y === a.slug)),
});
const deps = (pts: Record<string, number> = {}, rel = relData()): AiDeps => ({ recommend: scorer(pts), lanesOf, ...rel });
const ctx = (o: Partial<AiContext> & Pick<AiContext, "kind" | "phase">): AiContext => ({ me: [], foe: [], pool: [], foePool: [], ...o });

// user's team covers jungle / mid / abyssal / roaming: the open lane is slayer (= Offlane in RoV LAB)
const foeNoSlayer = () => [mk("f1", { lanes: ["jungle"] }), mk("f2", { lanes: ["mid"] }), mk("f3", { lanes: ["abyssal"] }), mk("f4", { lanes: ["roaming"] })];
const foeNoJungle = () => [mk("f1", { lanes: ["slayer"] }), mk("f2", { lanes: ["mid"] }), mk("f3", { lanes: ["abyssal"] }), mk("f4", { lanes: ["roaming"] })];

const intentOf = (foe: H[], foeBans: H[], candidates: H[], counters: [string, string, CounterLevel][] = []) => {
  const have = laneMatching(foe.map(lanesOf));
  return predictIntent({
    foe, foeBans, candidates,
    fillsOpenLane: (h) => laneMatching([...foe.map(lanesOf), lanesOf(h)]) > have,
    counterLevel: relData(counters).counterLevel,
  });
};
const byHero = (i: ReturnType<typeof intentOf>, slug: string) => i.candidates.find((c) => c.hero.slug === slug)!;

// ---------- Player Intent Prediction ----------

test("intent: probabilities are over legal candidates only, sum to 1, and are deterministic", () => {
  const cands = [mk("b"), mk("a"), mk("c")];
  const i = intentOf(foeNoSlayer(), [], cands);
  assert.deepEqual(i.candidates.map((c) => c.hero.slug).sort(), ["a", "b", "c"]);
  assert.ok(Math.abs(i.candidates.reduce((s, c) => s + c.p, 0) - 1) < 1e-9);
  assert.deepEqual(i.candidates.map((c) => c.hero.slug), ["a", "b", "c"]); // equal weights -> slug order
  assert.deepEqual(intentOf(foeNoSlayer(), [], cands), i);
});

test("intent: missing Offlane (slayer) favours heroes that can play it; flex Murad stays eligible", () => {
  const murad = mk("murad", { lanes: ["jungle", "slayer"] }); // primary lane jungle, also slayer
  const jungleOnly = mk("jungleOnly", { lanes: ["jungle"] });
  const slayerOnly = mk("slayerOnly", { lanes: ["slayer"] });
  const i = intentOf(foeNoSlayer(), [], [murad, jungleOnly, slayerOnly]);
  assert.equal(byHero(i, "murad").fillsLane, true);
  assert.equal(byHero(i, "slayerOnly").fillsLane, true);
  assert.equal(byHero(i, "jungleOnly").fillsLane, false);
  assert.ok(byHero(i, "murad").p > byHero(i, "jungleOnly").p * 3);
});

test("intent: missing Jungle also keeps the flex hero eligible (either lane counts)", () => {
  const murad = mk("murad", { lanes: ["jungle", "slayer"] });
  const slayerOnly = mk("slayerOnly", { lanes: ["slayer"] });
  const i = intentOf(foeNoJungle(), [], [murad, slayerOnly]);
  assert.equal(byHero(i, "murad").fillsLane, true);
  assert.equal(byHero(i, "slayerOnly").fillsLane, false);
  assert.equal(i.candidates[0].hero.slug, "murad");
});

test("intent: ban history with a supported relation (banned hero counters the candidate) adds evidence", () => {
  const omen = mk("omen");
  const murad = mk("murad", { lanes: ["jungle", "slayer"] });
  const other = mk("other", { lanes: ["jungle", "slayer"] });
  const none = intentOf(foeNoSlayer(), [omen], [murad, other]);
  const sup = intentOf(foeNoSlayer(), [omen], [murad, other], [["murad", "omen", "best"]]); // omen counters murad
  assert.equal(byHero(none, "murad").evidence, 0);
  assert.ok(byHero(sup, "murad").evidence > 0);
  assert.ok(byHero(sup, "murad").p > byHero(sup, "other").p);
  assert.equal(byHero(none, "murad").p, byHero(none, "other").p); // nothing invented without a relation
});

test("intent: counter DIRECTION is respected (candidate counters the banned hero = no evidence)", () => {
  const omen = mk("omen");
  const murad = mk("murad", { lanes: ["jungle", "slayer"] });
  const other = mk("other", { lanes: ["jungle", "slayer"] });
  const wrongWay = intentOf(foeNoSlayer(), [omen], [murad, other], [["omen", "murad", "best"]]); // murad counters omen
  assert.equal(byHero(wrongWay, "murad").evidence, 0);
  assert.equal(byHero(wrongWay, "murad").p, byHero(wrongWay, "other").p);
});

test("intent: evidence scales with counter strength (best > good > situational)", () => {
  const omen = mk("omen");
  const ev = (lvl: CounterLevel) => byHero(intentOf(foeNoSlayer(), [omen], [mk("c"), mk("d")], [["c", "omen", lvl]]), "c").evidence;
  assert.ok(ev("best") > ev("good") && ev("good") > ev("situational") && ev("situational") > 0);
});

test("intent: a ban that already explains itself (banned hero counters one of the user's picks) is weaker evidence", () => {
  const omen = mk("omen");
  const cands = [mk("c"), mk("d")];
  const plain = intentOf(foeNoSlayer(), [omen], cands, [["c", "omen", "best"]]);
  const explained = intentOf(foeNoSlayer(), [omen], cands, [["c", "omen", "best"], ["f1", "omen", "good"]]);
  assert.ok(byHero(explained, "c").evidence < byHero(plain, "c").evidence);
  assert.ok(byHero(explained, "c").evidence > 0);
});

test("intent: a hero everybody bans is weaker evidence than a niche ban", () => {
  // ban popularity is relative to the field (banned hero + legal candidates), so the field must contain a realistic spread:
  // `hot` (50%) is the field's most-banned hero in both runs; the banned hero is compared against it.
  const popular = mk("popular", { banRate: 50 });
  const niche = mk("niche", { banRate: 1 });
  const cands = [mk("c"), mk("d"), mk("hot", { banRate: 50 })];
  const viaPopular = intentOf(foeNoSlayer(), [popular], cands, [["c", "popular", "best"]]);
  const viaNiche = intentOf(foeNoSlayer(), [niche], cands, [["c", "niche", "best"]]);
  assert.ok(byHero(viaPopular, "c").evidence < byHero(viaNiche, "c").evidence);
});

test("intent: no information (nothing missing, nothing banned) = confidence 0; missing stats are neutral, not zero", () => {
  const flat = intentOf([], [], [mk("a"), mk("b")]); // empty team: every lane open, every candidate fits
  assert.equal(flat.confidence, 0);
  const full = intentOf([...foeNoSlayer(), mk("f5", { lanes: ["slayer"] })], [], [mk("a"), mk("b")]); // no lane left
  assert.equal(full.confidence, 0);
  const ghost = intentOf(foeNoSlayer(), [], [mk("ghost", { hasStats: false, lanes: ["slayer"] }), mk("real", { lanes: ["slayer"] })]);
  assert.ok(byHero(ghost, "ghost").p > 0);
});

test("intent: lane signal alone gives only low-to-moderate confidence; relation evidence raises it", () => {
  const cands = [mk("m", { lanes: ["slayer"] }), mk("x", { lanes: ["jungle"] }), mk("y", { lanes: ["jungle"] }), mk("z", { lanes: ["jungle"] })];
  const lane = intentOf(foeNoSlayer(), [], cands);
  const withEv = intentOf(foeNoSlayer(), [mk("omen")], cands, [["m", "omen", "best"]]);
  assert.ok(lane.confidence > 0 && lane.confidence <= 0.6);
  assert.ok(withEv.confidence > lane.confidence);
});

test("intent: empty candidate list is handled", () => {
  const i = intentOf(foeNoSlayer(), [], []);
  assert.deepEqual(i, { candidates: [], confidence: 0 });
});

// ---------- Ban phase 1 (Ban Rate first) ----------

test("ban 1: ban rate decides even when another hero is a far bigger threat", () => {
  const foePool = [mk("popular", { banRate: 30 }), mk("threat", { banRate: 25 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps({ threat: 100 }))!.slug, "popular");
});

test("ban 1: threat only breaks a tie (ban rates within 0.5 points)", () => {
  const foePool = [mk("a", { banRate: 30 }), mk("b", { banRate: 29.97 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps({ b: 3 }))!.slug, "b");
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps({ a: 3 }))!.slug, "a");
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps())!.slug, "a"); // full tie -> slug order
});

test("ban 1: speculative intent never overrides ban rate", () => {
  const foe = foeNoSlayer();
  const foePool = [mk("top", { banRate: 40, lanes: ["jungle"] }), mk("likely", { banRate: 5, lanes: ["slayer"] }), mk("b", { lanes: ["jungle"] }), mk("c", { lanes: ["jungle"] })];
  const rel = relData([["likely", "omen", "best"]]);
  const d = decide(ctx({ kind: "ban", phase: 1, foe, foePool, foeBans: [mk("omen")] }), deps({}, rel))!;
  assert.equal(d.slug, "top");
});

test("ban 1: stats-less heroes rank behind heroes with stats", () => {
  const foePool = [mk("ghost", { hasStats: false, banRate: 99 }), mk("real", { banRate: 0 })];
  assert.equal(decide(ctx({ kind: "ban", phase: 1, foePool }), deps({ ghost: 9 }))!.slug, "real");
});

// ---------- Ban phase 2 (TURNS phase 3) ----------

// five equal slayer candidates: nothing separates them except the (optional) intent signal
const five = () => ["alpha", "beta", "gamma", "delta", "zeta"].map((s) => mk(s, { lanes: ["slayer"] }));

test("ban 2: without ban history intent adds nothing; with supported ban history it tips an otherwise equal call", () => {
  const foe = foeNoSlayer();
  const base = decide(ctx({ kind: "ban", phase: 3, foe, foePool: five() }), deps())!;
  assert.equal(base.slug, "alpha"); // pure tie -> slug order
  const rel = relData([["zeta", "omen", "best"]]); // omen counters zeta; the user banned omen
  const tipped = decide(ctx({ kind: "ban", phase: 3, foe, foePool: five(), foeBans: [mk("omen")] }), deps({}, rel))!;
  assert.equal(tipped.slug, "zeta");
  // same ban history but no relation row in the data: no inference
  const noRel = decide(ctx({ kind: "ban", phase: 3, foe, foePool: five(), foeBans: [mk("omen")] }), deps())!;
  assert.equal(noRel.slug, "alpha");
});

test("ban 2: intent is bounded: a clearly bigger threat still wins", () => {
  const foe = foeNoSlayer();
  const rel = relData([["zeta", "omen", "best"]]);
  const d = decide(ctx({ kind: "ban", phase: 3, foe, foePool: five(), foeBans: [mk("omen")] }), deps({ beta: 3 }, rel))!;
  assert.equal(d.slug, "beta");
});

test("ban 2: intent does not beat overall ban statistics", () => {
  const foe = foeNoSlayer();
  const pool = five().map((h: H) => (h.slug === "gamma" ? mk("gamma", { lanes: ["slayer"], banRate: 60 }) : h));
  const rel = relData([["zeta", "omen", "best"]]);
  const d = decide(ctx({ kind: "ban", phase: 3, foe, foePool: pool, foeBans: [mk("omen")] }), deps({}, rel))!;
  assert.equal(d.slug, "gamma");
});

test("ban 2: missing and flex lanes: the lane the user still needs is targeted, flex heroes count for either lane", () => {
  const foe = foeNoSlayer(); // open: slayer
  const flex = mk("flex", { lanes: ["jungle", "slayer"] });
  const jungleOnly = mk("jungleOnly", { lanes: ["jungle"], banRate: 10 });
  assert.equal(decide(ctx({ kind: "ban", phase: 3, foe, foePool: [jungleOnly, flex] }), deps())!.slug, "flex");
  const foe2 = foeNoJungle(); // open: jungle -> the same flex hero is relevant again
  assert.equal(decide(ctx({ kind: "ban", phase: 3, foe: foe2, foePool: [mk("slayerOnly", { lanes: ["slayer"], banRate: 10 }), flex] }), deps())!.slug, "flex");
});

test("ban 2: a combo partner of the likely pick can be the better ban than the pick itself", () => {
  const foe = foeNoSlayer();
  const partner = mk("partner", { lanes: ["mid"] }); // does not fill the open lane
  const pool = [...five(), partner];
  const rel = relData([["zeta", "omen", "best"]], [["partner", "zeta"]]);
  const d = decide(ctx({ kind: "ban", phase: 3, foe, foePool: pool, foeBans: [mk("omen")] }), deps({ partner: 1.5 }, rel))!;
  assert.ok(["partner", "zeta"].includes(d.slug));
  assert.ok(pool.some((h) => h.slug === d.slug));
});

test("ban: predictions never produce an illegal ban (banned / taken / restricted heroes are not in foePool)", () => {
  const foe = foeNoSlayer();
  const foePool = five().filter((h: H) => h.slug !== "zeta"); // zeta already gone: banned, taken or Global-BP restricted
  const rel = relData([["zeta", "omen", "best"], ["beta", "omen", "good"]]);
  const d = decide(ctx({ kind: "ban", phase: 3, foe, foePool, foeBans: [mk("omen"), mk("zeta")] }), deps({}, rel))!;
  assert.ok(foePool.some((h: H) => h.slug === d.slug));
  assert.notEqual(d.slug, "zeta");
});

test("ban: works without any relation functions and is deterministic", () => {
  const c = ctx({ kind: "ban", phase: 3, foe: foeNoSlayer(), foePool: five(), foeBans: [mk("omen")] });
  const d1 = decide(c, { recommend: scorer(), lanesOf });
  const d2 = decide(c, { recommend: scorer(), lanesOf });
  assert.deepEqual(d1, d2);
  assert.ok(d1);
});
