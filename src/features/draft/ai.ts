// AI Opponent decision engine for the Draft Assistant. Pure + deterministic: no React, Supabase, network or randomness.
//
// One self-contained file on purpose. The repo test runner (node --experimental-strip-types) cannot resolve
// extensionless imports, so the two things that live elsewhere are injected through `AiDeps`:
//   recommend = recommendPicks from analyzeTeam.ts (the single source of counter / synergy / team-gap scoring)
//   lanesOf   = heroLanes from lib/heroPositions.ts
// The caller (useAiOpponent / page) has already applied series.ts rules (getAvailableHeroes etc.) and passes
// the legal pools in, so Global BP state is never re-implemented here.
import type { HeroLane, HeroSummary, Tier } from "@/types/hero";

type Slot = HeroSummary | null;
type Rec = { hero: HeroSummary; score: number; reasons?: string[] };

export interface AiDeps {
  recommend: (team: Slot[], pool: HeroSummary[], ctx: { enemyTeam: Slot[]; limit: number }) => Rec[];
  lanesOf: (h: HeroSummary) => HeroLane[];
}

export interface AiContext {
  kind: "ban" | "pick";
  /** TURNS phase: 1 = first bans, 2 = first picks, 3 = second bans, 4 = last picks. */
  phase: 1 | 2 | 3 | 4;
  /** The AI team's slots / the user's slots (null = empty). */
  me: Slot[];
  foe: Slot[];
  /** Heroes the AI may pick now (not taken, not Global-BP restricted for the AI team). */
  pool: HeroSummary[];
  /** Heroes the user may still pick (not taken, not restricted for the user). A ban must come from here. */
  foePool: HeroSummary[];
  /** Later games in which the AI team's picks from this game would be restricted (0 = no opportunity cost). */
  futureRestricted?: number;
  /** Stat samples below this shrink ban rate / win rate. 0 = never shrink (use 0 for Pro: its `matches` is a pick count). */
  minMatches?: number;
  /** Internal search depth (1 = no lookahead). Not a user setting. */
  depth?: number;
  /** Candidates kept for lookahead. */
  beam?: number;
}

export interface AiDecision {
  slug: string;
  kind: "ban" | "pick";
  score: number;
  /** Short Thai explanation. */
  reason: string;
  /** Number of distinct (memoised) scorer calls: the work done, for benchmarks. */
  calls: number;
}

export const DEFAULT_DEPTH = 2;
export const DEFAULT_BEAM = 8;
export const RESPONSES = 3; // foe replies modelled per candidate
const GAMMA = 0.5; // weight of future value
const BAN_RATE_SCALE = 10; // ban rate % -> points (same scale as recommendPicks scores)
const LANE_COLLISION = -3; // picking a hero that adds no new lane to the team
const DENIAL_WEIGHT = 0.25;
const COST_WEIGHT = 0.5; // Global BP opportunity cost
const REGRET_MARGIN = 2; // current edge over the best replacement at which saving the hero stops making sense
const TIER_PTS: Record<Tier, number> = { "S+": 2.5, S: 2, A: 1, B: 0.5, C: 0 };
const ALL_LANES: HeroLane[] = ["slayer", "jungle", "mid", "abyssal", "roaming"];

const filled = (t: Slot[]) => t.filter((h): h is HeroSummary => h !== null);
const bySlug = (a: HeroSummary, b: HeroSummary) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

// ---------- lanes ----------

/** Largest number of heroes that can hold pairwise-different lanes at once (augmenting paths). */
export function laneMatching(lanes: HeroLane[][]): number {
  const owner = new Map<HeroLane, number>();
  const assign = (i: number, seen: Set<HeroLane>): boolean => {
    for (const l of lanes[i]) {
      if (seen.has(l)) continue;
      seen.add(l);
      const o = owner.get(l);
      if (o === undefined || assign(o, seen)) {
        owner.set(l, i);
        return true;
      }
    }
    return false;
  };
  let n = 0;
  for (let i = 0; i < lanes.length; i++) if (assign(i, new Set())) n++;
  return n;
}

/** Number of ways to give every hero a different lane (capped). More ways = more ambiguity kept open. 0 = lane collision. */
export function countAssignments(lanes: HeroLane[][], cap = 64): number {
  let n = 0;
  const used = new Set<HeroLane>();
  const go = (i: number) => {
    if (n >= cap) return;
    if (i === lanes.length) {
      n++;
      return;
    }
    for (const l of lanes[i]) {
      if (used.has(l)) continue;
      used.add(l);
      go(i + 1);
      used.delete(l);
    }
  };
  go(0);
  return n;
}

// ---------- stats ----------

// hasStats=false means no row (N/A), never a real 0: it gets no ban-rate points.
function banRatePts(h: HeroSummary, minMatches: number): number | null {
  const s = h.stat;
  if (!s.hasStats) return null;
  const w = minMatches > 0 && s.matches > 0 ? Math.min(1, s.matches / minMatches) : 1;
  return (s.banRate * w) / BAN_RATE_SCALE;
}

// Bucket-independent strength of a hero (tier + reliable win rate): what it is worth in the games still to come.
function baseValue(h: HeroSummary, minMatches: number): number {
  const s = h.stat;
  if (!s.hasStats) return 0;
  const reliable = s.winRate > 0 && (s.matches === 0 || s.matches >= Math.max(1, minMatches));
  return TIER_PTS[s.tier] + (reliable ? clamp((s.winRate - 50) * 0.5, -1, 1.5) : 0);
}

// ---------- main entry ----------

export function decide(c: AiContext, d: AiDeps): AiDecision | null {
  const depth = Math.max(1, Math.trunc(c.depth ?? DEFAULT_DEPTH));
  const beam = Math.max(1, Math.trunc(c.beam ?? DEFAULT_BEAM));
  const minMatches = c.minMatches ?? 0;
  const me = filled(c.me);
  const foe = filled(c.foe);

  // The scorer already drops heroes on either team, so simulating a pick = adding the hero to a team array.
  const memo = new Map<string, Rec[]>();
  let calls = 0;
  const sig = (t: HeroSummary[]) => t.map((h) => h.slug).sort().join(",");
  const rec = (side: "m" | "f", team: HeroSummary[], enemy: HeroSummary[]): Rec[] => {
    const key = `${side}|${sig(team)}|${sig(enemy)}`;
    let out = memo.get(key);
    if (!out) {
      calls++;
      const pool = side === "m" ? c.pool : c.foePool;
      out = d
        .recommend(team, pool, { enemyTeam: enemy, limit: pool.length })
        .slice()
        .sort((a, b) => b.score - a.score || bySlug(a.hero, b.hero));
      memo.set(key, out);
    }
    return out;
  };
  const lanes = (t: HeroSummary[]) => t.map((h) => d.lanesOf(h));

  // ---------------- bans ----------------
  if (c.kind === "ban") {
    if (c.foePool.length === 0) return null;
    // how dangerous each hero is for the AI: counters vs the AI team, synergy with the user's team, lane/gap fit
    const threat = new Map(rec("f", foe, me).map((r) => [r.hero.slug, r.score] as const));
    let best: { h: HeroSummary; score: number; why: string } | null = null;
    const consider = (h: HeroSummary, score: number, why: string) => {
      if (!best || score > best.score || (score === best.score && h.slug < best.h.slug)) best = { h, score, why };
    };

    if (c.phase === 1) {
      // Ban phase 1: ban rate first. Threat is only a tie-breaker (max ~0.8 pt = 8% ban rate).
      for (const h of c.foePool) {
        const pts = banRatePts(h, minMatches);
        const t = threat.get(h.slug) ?? 0;
        if (pts !== null) consider(h, pts + 0.1 * t, `อัตราแบน ${h.stat.banRate.toFixed(1)}% (สถิติที่เลือก)`);
        else if (h.stat.hasStats) consider(h, TIER_PTS[h.stat.tier] * 0.5 + 0.1 * t, `ไม่มีอัตราแบน ใช้ Tier ${h.stat.tier} แทน`);
        else consider(h, 0.1 * t, "ไม่มีสถิติ ประเมินจากความเสี่ยงต่อทีมเรา");
      }
    } else {
      // Ban phase 2: deny the user's best completion, i.e. heroes that fill the user's open lanes (scarce ones first),
      // beat our team, or combo with theirs. Ban rate only counts half so we do not just ban the most popular hero.
      const foeLanes = lanes(foe);
      const have = laneMatching(foeLanes);
      const open = ALL_LANES.filter((l) => laneMatching([...foeLanes, [l]]) > have);
      const supply = new Map<HeroLane, number>(open.map((l) => [l, c.foePool.filter((h) => d.lanesOf(h).includes(l)).length] as const));
      for (const h of c.foePool) {
        const hits = d.lanesOf(h).filter((l) => supply.has(l));
        const laneVal = hits.reduce((s, l) => s + 2 / Math.sqrt(Math.max(1, supply.get(l) ?? 1)), 0) + 0.5 * Math.max(0, hits.length - 1);
        const pts = banRatePts(h, minMatches) ?? 0;
        const t = threat.get(h.slug) ?? 0;
        const why = hits.length > 0 ? "ตัวที่ทีมศัตรูใช้เติมเลนที่ยังขาด/ชนะทางทีมเรา" : "ตัวที่ชนะทางหรือเข้าคอมโบกับทีมศัตรูมากที่สุด";
        consider(h, t + laneVal + 0.5 * pts, why);
      }
    }
    const b = best as { h: HeroSummary; score: number; why: string } | null;
    return b ? { slug: b.h.slug, kind: "ban", score: b.score, reason: b.why, calls } : null;
  }

  // ---------------- picks ----------------
  if (c.pool.length === 0) return null;
  const futureRestricted = c.futureRestricted ?? 0;
  const mineRecs = rec("m", me, foe);
  if (mineRecs.length === 0) return null;
  const foeScore = new Map(rec("f", foe, me).map((r) => [r.hero.slug, r.score] as const));

  const laneTerm = (t: HeroSummary[], h: HeroSummary) => (laneMatching(lanes([...t, h])) > laneMatching(lanes(t)) ? 0 : LANE_COLLISION);

  // Global BP opportunity cost: what the hero is worth in later games, discounted by how clearly it beats its
  // replacement now (a clearly superior current matchup is never sacrificed) and by how replaceable it is later.
  const oppCost = (h: HeroSummary, myScore: number): number => {
    if (futureRestricted <= 0) return 0;
    const hl = d.lanesOf(h);
    const sameLane = (x: HeroSummary) => d.lanesOf(x).some((l) => hl.includes(l));
    const alt = mineRecs.find((r) => r.hero.slug !== h.slug && sameLane(r.hero));
    const regret = alt ? myScore - alt.score : REGRET_MARGIN; // no replacement = irreplaceable now: use it
    const shrink = clamp(1 - regret / REGRET_MARGIN, 0, 1);
    const v = baseValue(h, minMatches);
    const peers = mineRecs.filter((r) => sameLane(r.hero) && baseValue(r.hero, minMatches) >= 0.8 * v).length;
    return COST_WEIGHT * v * (futureRestricted / (futureRestricted + 1)) * shrink * (1 / Math.sqrt(Math.max(1, peers)));
  };

  const adjusted = (r: Rec): number => {
    const next = [...me, r.hero];
    let v = r.score + laneTerm(me, r.hero);
    // early picks: keep lane options open (small, never outweighs team strength)
    if (c.phase === 2 && next.length < 5) v += Math.min(0.8, 0.4 * Math.log2(Math.max(1, countAssignments(lanes(next)))));
    v += DENIAL_WEIGHT * Math.max(0, foeScore.get(r.hero.slug) ?? 0);
    v -= oppCost(r.hero, r.score);
    return v;
  };

  // my best next pick in a simulated position
  const nextBest = (t: HeroSummary[], f: HeroSummary[]): { hero: HeroSummary; v: number } | null => {
    let out: { hero: HeroSummary; v: number } | null = null;
    for (const r of rec("m", t, f).slice(0, 3)) {
      const v = r.score + laneTerm(t, r.hero);
      if (!out || v > out.v) out = { hero: r.hero, v };
    }
    return out;
  };

  // future value after I hold `t`: model the foe's top replies, then my best continuation (recursive for depth > 2)
  const lookValue = (t: HeroSummary[], f: HeroSummary[], left: number): number => {
    if (left <= 0 || t.length >= 5) return 0;
    const replies: (HeroSummary | null)[] = f.length >= 5 ? [null] : rec("f", f, t).slice(0, RESPONSES).map((r) => r.hero);
    if (replies.length === 0) replies.push(null);
    const vals = replies.map((r) => {
      const f2 = r ? [...f, r] : f;
      const nb = nextBest(t, f2);
      if (!nb) return 0;
      return nb.v + (left > 1 ? GAMMA * lookValue([...t, nb.hero], f2, left - 1) : 0);
    });
    return 0.5 * (vals.reduce((a, b) => a + b, 0) / vals.length) + 0.5 * Math.min(...vals); // mean + worst case
  };

  const top = mineRecs
    .slice(0, beam * 4)
    .map((r) => ({ r, v: adjusted(r) }))
    .sort((a, b) => b.v - a.v || bySlug(a.r.hero, b.r.hero))
    .slice(0, beam);

  let pick: { r: Rec; total: number } | null = null;
  for (const x of top) {
    const total = depth > 1 ? x.v + GAMMA * lookValue([...me, x.r.hero], foe, depth - 1) : x.v;
    if (!pick || total > pick.total || (total === pick.total && x.r.hero.slug < pick.r.hero.slug)) pick = { r: x.r, total };
  }
  if (!pick) return null;
  const why = pick.r.reasons?.slice(0, 2).join(" · ") || "คะแนนรวมสูงสุดเมื่อมองล่วงหน้า";
  return { slug: pick.r.hero.slug, kind: "pick", score: pick.total, reason: why, calls };
}
