// Benchmark of the REAL decision path (recommendPicks + decide) on ~130 synthetic heroes.
// Run: node scripts/bench-draft-ai.mjs      (no new dependency: loads the app's TS through Vite's SSR loader)
// Wall time depends on the machine; to estimate a phone multiply by ~4-6x or run it under Chrome CPU throttling.
import { createServer } from "vite";

const N = Number(process.env.HEROES ?? 130);
const RUNS = Number(process.env.RUNS ?? 30);
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const A = await server.ssrLoadModule("/src/features/draft/analyzeTeam.ts");
  const AI = await server.ssrLoadModule("/src/features/draft/ai.ts");
  const LANES = ["slayer", "jungle", "mid", "abyssal", "roaming"];
  const heroes = Array.from({ length: N }, (_, i) => ({
    id: `h${i}`, slug: `h${i}`, name: `h${i}`, nameTh: `h${i}`, role: "fighter", lane: LANES[i % 5], roles: ["fighter"],
    lanes: i % 3 === 0 ? [LANES[i % 5], LANES[(i + 1) % 5]] : [LANES[i % 5]], difficulty: "easy", icon: "",
    stat: { patch: "p", rankTier: "all", winRate: 46 + (i % 9), pickRate: (i * 3) % 25, banRate: (i * 7) % 40, tier: ["S+", "S", "A", "B", "C"][i % 5], matches: 500, hasStats: true },
  }));
  const counters = [];
  const synergies = [];
  for (let i = 0; i < N; i++) {
    for (const k of [1, 5, 11]) counters.push({ victimId: `h${i}`, counterId: `h${(i + k) % N}`, strength: ["best", "good", "situational"][(i + k) % 3], reason: "", laneTip: "" });
    synergies.push({ heroId: `h${i}`, partnerId: `h${(i + 2) % N}`, reason: "" });
  }
  const relations = { counters, synergies };
  const rel = A.indexRelations(relations);
  let calls = 0;
  const deps = {
    recommend: (team, pool, ctx) => (calls++, A.recommendPicks(team, pool, { enemyTeam: ctx.enemyTeam, relations, limit: ctx.limit, opponentPool: ctx.opponentPool })),
    lanesOf: (h) => h.lanes,
    counterLevel: (v, c) => rel.counterOf.get(`${v.id}>${c.id}`)?.strength ?? null,
    hasSynergy: (a, b) => rel.synergy.has(`${a.id}|${b.id}`),
  };
  const me = heroes.slice(0, 2), foe = heroes.slice(2, 5), pool = heroes.slice(5);
  const stats = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return `median ${s[Math.floor(s.length / 2)].toFixed(1)} ms, p95 ${s[Math.floor(s.length * 0.95)].toFixed(1)} ms, max ${s[s.length - 1].toFixed(1)} ms`;
  };
  const run = (label, fn) => {
    fn(); // warm-up (JIT + caches)
    const t = [];
    for (let i = 0; i < RUNS; i++) {
      const t0 = performance.now();
      fn();
      t.push(performance.now() - t0);
    }
    console.log(`${label}: ${stats(t)}`);
  };
  console.log(`heroes=${N} counters=${counters.length} synergies=${synergies.length} runs=${RUNS}`);
  const cold = performance.now();
  A.recommendPicks(me, pool, { enemyTeam: foe, relations: { counters, synergies }, limit: pool.length, opponentPool: pool });
  console.log(`recommendPicks, cold relation index: ${(performance.now() - cold).toFixed(1)} ms (first call incl. JIT)`);
  run("recommendPicks (warm index)", () => A.recommendPicks(me, pool, { enemyTeam: foe, relations, limit: pool.length, opponentPool: pool }));
  run("decide pick (depth 2, beam 8)", () => (calls = 0, AI.decide({ kind: "pick", phase: 2, me, foe, pool, foePool: pool, futureRestricted: 2, minMatches: 100 }, deps)));
  console.log(`  scorer calls per pick decision: ${calls}`);
  run("decide ban phase 1", () => AI.decide({ kind: "ban", phase: 1, me, foe, pool, foePool: pool, minMatches: 100 }, deps));
  run("decide ban phase 2 (with intent)", () => AI.decide({ kind: "ban", phase: 3, me, foe, pool, foePool: pool, foeBans: heroes.slice(5, 8), minMatches: 100 }, deps));
} finally {
  await server.close();
}
