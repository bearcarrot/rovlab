// AI Opponent decision engine for the Draft Assistant. Pure + deterministic: no React, Supabase, network or randomness.
//
// One self-contained file on purpose. The repo test runner (node --experimental-strip-types) cannot resolve
// extensionless imports, so the two things that live elsewhere are injected through `AiDeps`:
//   recommend = recommendPicks from analyzeTeam.ts (the single source of counter / synergy / team-gap scoring)
//   lanesOf   = heroLanes from lib/heroPositions.ts
// The caller (useAiOpponent / page) has already applied series.ts rules (getAvailableHeroes etc.) and passes
// the legal pools in, so Global BP state is never re-implemented here.
import type { HeroLane, HeroSummary, Tier } from "@/types/hero";
import { buildMetaScorer } from "./metaPriority.ts";
import { t as tr } from "../../i18n/t.ts";

type Slot = HeroSummary | null;
/** metaBonus = meta-demand points (ban/pick rate) already inside `score`; ban threat subtracts it so the rates are not counted twice. */
type Rec = { hero: HeroSummary; score: number; reasons?: string[]; metaBonus?: number };

export type CounterLevel = "best" | "good" | "situational";

export interface AiDeps {
  /** opponentPool = heroes the OTHER team may still legally pick (lets the scorer price Future Counter Risk). */
  recommend: (team: Slot[], pool: HeroSummary[], ctx: { enemyTeam: Slot[]; limit: number; opponentPool?: HeroSummary[] }) => Rec[];
  lanesOf: (h: HeroSummary) => HeroLane[];
  /**
   * Direction matters: the level at which `counter` counters `victim`, or null when the data has no such row.
   * null means "unknown", never "safe" and never proof of a relationship. Optional: without it intent uses lane fit + pick rate only.
   */
  counterLevel?: (victim: HeroSummary, counter: HeroSummary) => CounterLevel | null;
  /** True when the data lists a combo between the two heroes (either direction). */
  hasSynergy?: (a: HeroSummary, b: HeroSummary) => boolean;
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
  /** Heroes the user has banned in this game (input of Player Intent Prediction, ban phase 2 only). */
  foeBans?: HeroSummary[];
  /** Later games in which the AI team's picks from this game would be restricted (0 = no opportunity cost). */
  futureRestricted?: number;
  /** Stat samples below this shrink ban rate / win rate. 0 = never shrink (use 0 for Pro: its `matches` is a pick count). */
  minMatches?: number;
  /**
   * Picks the user's team makes before the AI's next turn (draft order). 0 = none (e.g. Rank step 1-2-2-2-2-1 while the AI still
   * has a pick in the same step), so denying a contested hero is worth nothing. Default 1 = alternating turns (previous behavior).
   */
  foePicksBeforeMe?: number;
  /** Internal search depth (1 = no lookahead). Not a user setting. */
  depth?: number;
  /** Candidates kept for lookahead. */
  beam?: number;
  /** Return ranked legal ban alternatives for the manual Suggest Ban UI. */
  banAlternatives?: number;
}

export interface AiDecision {
  slug: string;
  kind: "ban" | "pick";
  score: number;
  /** Short Thai explanation. */
  reason: string;
  /** Number of distinct (memoised) scorer calls: the work done, for benchmarks. */
  calls: number;
  /** Optional ranked alternatives; only populated when requested by the caller. */
  alternatives?: { slug: string; kind: "ban"; score: number; reason: string }[];
}

export const DEFAULT_DEPTH = 2;
export const DEFAULT_BEAM = 8;
export const RESPONSES = 3; // foe replies modelled per candidate
const GAMMA = 0.5; // weight of future value
const BAN_RATE_SCALE = 10; // ban rate % -> points (same scale as recommendPicks scores)
const BAN1_TIE = 0.05; // ban phase 1: ban rates within 0.5 percentage points count as tied (Threat may then break the tie)
const PICK_BAN_PTS = 0.5; // ban phase 1: max points (= 5 ban-rate percentage points) a top pick-rate hero gains over a low one
const LANE_COLLISION = -3; // picking a hero that adds no new lane to the team
const DENIAL_WEIGHT = 0.25;
const COST_WEIGHT = 0.5; // Global BP opportunity cost
const REGRET_MARGIN = 2; // current edge over the best replacement at which saving the hero stops making sense
const TIER_PTS: Record<Tier, number> = { "S+": 2.5, S: 2, A: 1, B: 0.5, C: 0 };
const ALL_LANES: HeroLane[] = ["slayer", "jungle", "mid", "abyssal", "roaming"];

// Early-pick role concealment (draft flexibility). Bounded: the whole term stays within [-CONCEAL_FORCED, CONCEAL_CAP] points.
const CONCEAL_STEP = 0.4; // points per doubling of the number of valid lane assignments
const CONCEAL_CAP = 0.8;
const CONCEAL_FORCED = 0.3; // penalty when the team's lane assignment has become unique (the opponent can read it)

// Player Intent Prediction (a bounded heuristic, not a calibrated probability).
const LANE_MISS = 0.15; // weight of a candidate that adds no lane the user's team lacks (still possible: off-lane picks happen)
const EVIDENCE_W: Record<CounterLevel, number> = { best: 1, good: 0.6, situational: 0.3 };
const EVIDENCE_CAP = 2; // evidence points per candidate
const EVIDENCE_GAIN = 0.5; // each evidence point multiplies a candidate's weight by +50% (cap => x2)
const GENERIC_BAN_DISCOUNT = 0.6; // a ban of a hero that everybody bans says little about this user's plan
const EXPLAINED_FACTOR = 0.5; // the banned hero already counters one of the user's picks: that explains the ban without a future pick
const INTENT_MAX = 1.2; // hard cap (points) of what intent can add to a ban score; ban rate / threat / lane need still dominate
const SYNERGY_DENIAL = 0.5; // banning a combo partner of a likely pick is worth half of banning the pick itself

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

/**
 * Early-pick role concealment for a team (every hero's FULL lane list, so flex heroes count for all their lanes).
 * Reward = how many valid one-lane-each assignments remain (log scale, capped). Penalty = the assignment is unique, which
 * reads out the lane plan (e.g. Slayer/Roaming + Roaming-only can only be Slayer + Roaming).
 *  - 0 valid assignments (lane collision) is NOT flexibility: it earns nothing here (the caller's collision penalty applies).
 *  - Repeated roles are fine as long as the full lane options keep >= 2 assignments open.
 *  - Weight fades linearly as the team fills ((5 - size) / 4: 1 for the first hero, 0.25 for the fourth, 0 at five), so the
 *    last picks are about completing the composition, not hiding it.
 * Bounded to [-CONCEAL_FORCED, CONCEAL_CAP] points: it can tip close calls, never replace a clearly stronger pick.
 */
export function concealmentTerm(teamLanes: HeroLane[][]): number {
  const size = teamLanes.length;
  if (size === 0 || size >= 5) return 0;
  const w = (5 - size) / 4;
  const n = countAssignments(teamLanes);
  let v = Math.min(CONCEAL_CAP, CONCEAL_STEP * Math.log2(Math.max(1, n)));
  if (size >= 2 && n === 1) v -= CONCEAL_FORCED;
  return v * w;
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

// ---------- Player Intent Prediction ----------

export interface IntentInput {
  /** The user's picks so far. */
  foe: HeroSummary[];
  /** Heroes the user banned. */
  foeBans: HeroSummary[];
  /** Heroes the user can still legally pick: the only ones that can ever get probability. */
  candidates: HeroSummary[];
  /** True when the hero can take a lane the user's team still lacks (ANY of its lanes counts: flex heroes stay eligible). */
  fillsOpenLane: (h: HeroSummary) => boolean;
  counterLevel?: AiDeps["counterLevel"];
}
export interface IntentCandidate {
  hero: HeroSummary;
  /** Share of the (heuristic) intent mass, sums to 1 over all candidates. */
  p: number;
  fillsLane: boolean;
  /** Ban-history evidence points (0 = none). */
  evidence: number;
}
export interface Intent {
  /** Sorted by p desc, then slug. */
  candidates: IntentCandidate[];
  /** 0..1: how informative the signals are. Flat input (nothing to infer from) gives 0 and intent then adds nothing. */
  confidence: number;
}

/**
 * What might the user pick next? Three signals multiply into a weight per legal candidate:
 *  1. open lane   - the candidate can take a lane the user's team still lacks (flex heroes: any lane counts)
 *  2. pick rate   - relative popularity (missing stats = neutral, not zero)
 *  3. ban history - ONLY via data: if banned hero B counters candidate C (counterLevel(C, B), victim first) the ban may have
 *                   protected C. Discounted when B is banned by everyone anyway, or when B already counters one of the
 *                   user's picks (that explains the ban). No relation row = no evidence (never invented).
 */
export function predictIntent(i: IntentInput): Intent {
  const n = i.candidates.length;
  if (n === 0) return { candidates: [], confidence: 0 };
  const known = (h: HeroSummary) => h.stat.hasStats;
  const maxPick = Math.max(0, ...i.candidates.filter(known).map((h) => h.stat.pickRate));
  const maxBan = Math.max(0, ...[...i.foeBans, ...i.candidates].filter(known).map((h) => h.stat.banRate));
  const generic = (b: HeroSummary) => (known(b) && maxBan > 0 ? clamp(b.stat.banRate / maxBan, 0, 1) : 0.5);
  const cl = i.counterLevel;
  const bans = i.foeBans.map((b) => ({
    b,
    w: 1 - GENERIC_BAN_DISCOUNT * generic(b),
    explained: cl ? i.foe.some((f) => cl(f, b) !== null) : false,
  }));

  let fillCount = 0;
  let maxEv = 0;
  const rows = i.candidates.map((hero) => {
    let ev = 0;
    if (cl) {
      for (const x of bans) {
        if (x.b.slug === hero.slug) continue;
        const lvl = cl(hero, x.b); // x.b counters hero?
        if (lvl) ev += EVIDENCE_W[lvl] * x.w * (x.explained ? EXPLAINED_FACTOR : 1);
      }
    }
    ev = Math.min(ev, EVIDENCE_CAP);
    const fillsLane = i.fillsOpenLane(hero);
    if (fillsLane) fillCount++;
    if (ev > maxEv) maxEv = ev;
    const pickW = known(hero) && maxPick > 0 ? 0.6 + (0.8 * hero.stat.pickRate) / maxPick : 1;
    return { hero, fillsLane, evidence: ev, raw: (fillsLane ? 1 : LANE_MISS) * pickW * (1 + EVIDENCE_GAIN * ev) };
  });
  const total = rows.reduce((s, r) => s + r.raw, 0);
  const candidates = rows
    .map((r) => ({ hero: r.hero, p: r.raw / total, fillsLane: r.fillsLane, evidence: r.evidence }))
    .sort((a, b) => b.p - a.p || bySlug(a.hero, b.hero));
  // lane signal is informative only when it separates candidates (all fit or none fit = no information)
  const laneSignal = fillCount === 0 || fillCount === n ? 0 : 1 - fillCount / n;
  const confidence = clamp(0.6 * laneSignal + 0.4 * (maxEv / EVIDENCE_CAP), 0, 1);
  return { candidates, confidence };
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
        .recommend(team, pool, { enemyTeam: enemy, limit: pool.length, opponentPool: side === "m" ? c.foePool : c.pool })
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
    // how dangerous each hero is for the AI: counters vs the AI team, synergy with the user's team, lane/gap fit.
    // The recommender's meta-demand bonus (ban/pick rate) is removed: bans score those rates themselves below.
    const threat = new Map(rec("f", foe, me).map((r) => [r.hero.slug, r.score - (r.metaBonus ?? 0)] as const));
    let best: { h: HeroSummary; score: number; why: string } | null = null;
    const ranked: { h: HeroSummary; score: number; why: string }[] = [];
    const consider = (h: HeroSummary, score: number, why: string) => {
      const row = { h, score, why };
      ranked.push(row);
      if (!best || score > best.score || (score === best.score && h.slug < best.h.slug)) best = row;
    };

    if (c.phase === 1) {
      // Ban phase 1: ban rate decides, plus up to PICK_BAN_PTS for a high pick rate (percentile in the pool, shrunk by sample size).
      // Threat only separates heroes whose combined points are tied (within BAN1_TIE).
      // Heroes without a stats row (N/A) rank behind every hero with one; they are only chosen when nobody has stats.
      // Player intent is deliberately NOT used here: it is speculative and must not override the ban rate.
      const metaOf = buildMetaScorer(c.foePool.filter((h) => h.stat.hasStats).map((h) => h.stat));
      const rows = c.foePool.map((h) => {
        const base = banRatePts(h, minMatches);
        const m = h.stat.hasStats ? metaOf(h.stat) : null;
        return { h, pts: base === null || !m ? base : base + PICK_BAN_PTS * m.pick * m.reliability, t: threat.get(h.slug) ?? 0 };
      });
      const withStats = rows.filter((r) => r.pts !== null);
      const field = withStats.length > 0 ? withStats : rows;
      const top = Math.max(...field.map((r) => r.pts ?? 0));
      const tied = field.filter((r) => (r.pts ?? 0) >= top - BAN1_TIE).sort((a, b) => b.t - a.t || bySlug(a.h, b.h));
      const w = tied[0];
      const why =
        w.pts !== null
          ? tr("อัตราแบน {banRate}% (สถิติที่เลือก) · อัตราเลือก {pickRate}%", { banRate: w.h.stat.banRate.toFixed(1), pickRate: w.h.stat.pickRate.toFixed(1) })
          : tr("ไม่มีสถิติ ประเมินจากความเสี่ยงต่อทีมเรา");
      const alternatives = c.banAlternatives
        ? [w, ...rows.filter((r) => r.h.slug !== w.h.slug).sort((a, b) => (b.pts ?? 0) - (a.pts ?? 0) || b.t - a.t || bySlug(a.h, b.h))]
            .slice(0, Math.max(1, Math.trunc(c.banAlternatives)))
            .map((r) => ({
              slug: r.h.slug,
              kind: "ban" as const,
              score: (r.pts ?? 0) + 0.1 * r.t,
              reason: r.pts !== null
                ? tr("อัตราแบน {banRate}% (สถิติที่เลือก) · อัตราเลือก {pickRate}%", { banRate: r.h.stat.banRate.toFixed(1), pickRate: r.h.stat.pickRate.toFixed(1) })
                : tr("ไม่มีสถิติ ประเมินจากความเสี่ยงต่อทีมเรา"),
            }))
        : undefined;
      return { slug: w.h.slug, kind: "ban", score: (w.pts ?? 0) + 0.1 * w.t, reason: why, calls, ...(alternatives ? { alternatives } : {}) };
    } else {
      // Ban phase 2: deny the user's best completion, i.e. heroes that fill the user's open lanes (scarce ones first),
      // beat our team, or combo with theirs. Ban rate only counts half so we do not just ban the most popular hero.
      // On top, a BOUNDED player-intent term (<= INTENT_MAX): who the user probably wants next, given the open lanes,
      // pick rate and their ban history. It can tip close calls but never outweighs threat, lane need or ban rate.
      // Pick rate enters ONLY through that intent term here (and the threat above has the meta bonus removed): never counted twice.
      const foeLanes = lanes(foe);
      const have = laneMatching(foeLanes);
      const open = ALL_LANES.filter((l) => laneMatching([...foeLanes, [l]]) > have);
      const supply = new Map<HeroLane, number>(open.map((l) => [l, c.foePool.filter((h) => d.lanesOf(h).includes(l)).length] as const));

      const intent = predictIntent({
        foe,
        foeBans: c.foeBans ?? [],
        candidates: c.foePool,
        fillsOpenLane: (h) => laneMatching([...foeLanes, d.lanesOf(h)]) > have,
        counterLevel: d.counterLevel,
      });
      const pMax = intent.candidates[0]?.p ?? 0;
      const p4 = intent.candidates[3]?.p ?? 0; // 4th most likely pick = how replaceable the likely picks are
      const pOf = new Map(intent.candidates.map((x) => [x.hero.slug, x.p] as const));
      const likely = intent.candidates.slice(0, 5);
      const intentPts = (h: HeroSummary): number => {
        if (pMax <= 0 || intent.confidence <= 0) return 0;
        const p = pOf.get(h.slug) ?? 0;
        // denial value of the hero itself: high only when it clearly stands out from its replacements
        let v = p > 0 ? (p / pMax) * clamp(1 - p4 / p, 0, 1) : 0;
        // banning a combo partner of a likely pick also disrupts the plan
        if (d.hasSynergy) for (const x of likely) if (x.hero.slug !== h.slug && d.hasSynergy(h, x.hero)) v += SYNERGY_DENIAL * (x.p / pMax);
        return INTENT_MAX * intent.confidence * Math.min(1, v);
      };

      for (const h of c.foePool) {
        const hits = d.lanesOf(h).filter((l) => supply.has(l));
        const laneVal = hits.reduce((s, l) => s + 2 / Math.sqrt(Math.max(1, supply.get(l) ?? 1)), 0) + 0.5 * Math.max(0, hits.length - 1);
        const pts = banRatePts(h, minMatches) ?? 0;
        const t = threat.get(h.slug) ?? 0;
        const ip = intentPts(h);
        const base = hits.length > 0 ? tr("ตัวที่ทีมศัตรูใช้เติมเลนที่ยังขาด/ชนะทางทีมเรา") : tr("ตัวที่ชนะทางหรือเข้าคอมโบกับทีมศัตรูมากที่สุด");
        consider(h, t + laneVal + 0.5 * pts + ip, ip >= 0.3 ? tr("{base} · อาจตรงกับแผนที่ผู้เล่นน่าจะเลือก", { base }) : base);
      }
    }
    const b = best as { h: HeroSummary; score: number; why: string } | null;
    if (!b) return null;
    const alternatives = c.banAlternatives
      ? [b, ...ranked.filter((r) => r.h.slug !== b.h.slug).sort((x, y) => y.score - x.score || bySlug(x.h, y.h))]
          .slice(0, Math.max(1, Math.trunc(c.banAlternatives)))
          .map((r) => ({ slug: r.h.slug, kind: "ban" as const, score: r.score, reason: r.why }))
      : undefined;
    return { slug: b.h.slug, kind: "ban", score: b.score, reason: b.why, calls, ...(alternatives ? { alternatives } : {}) };
  }

  // ---------------- picks ----------------
  if (c.pool.length === 0) return null;
  const futureRestricted = c.futureRestricted ?? 0;
  // mineRecs already include the meta-demand bonus (ban/pick rate of heroes that escaped the bans); foeScore includes it too,
  // so the denial term below grows for contested heroes the user would likely take. Only legal foe picks have a foe score.
  const mineRecs = rec("m", me, foe);
  if (mineRecs.length === 0) return null;
  const foeScore = new Map(rec("f", foe, me).map((r) => [r.hero.slug, r.score] as const));
  const denial = (c.foePicksBeforeMe ?? 1) > 0 ? DENIAL_WEIGHT : 0; // the user cannot take a hero before our next turn: nothing to deny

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
    // early picks (phase 2 = first picks): do not reveal the lane plan. Fades as the team fills; the last picks (phase 4)
    // only complete the composition (laneTerm above already punishes a hero that adds no new lane).
    if (c.phase === 2) v += concealmentTerm(lanes(next));
    v += denial * Math.max(0, foeScore.get(r.hero.slug) ?? 0);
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
  const why = pick.r.reasons?.slice(0, 2).join(" · ") || tr("คะแนนรวมสูงสุดเมื่อมองล่วงหน้า");
  return { slug: pick.r.hero.slug, kind: "pick", score: pick.total, reason: why, calls };
}
