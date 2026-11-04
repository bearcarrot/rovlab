/**
 * Shared meta-demand signal for AI Ban/Pick decisions.
 * Pure + deterministic: no I/O, reuses already-loaded hero stats.
 *
 * Ban rate and pick rate become percentiles inside the candidate pool (0..1), so a 3% pick rate and a 30% ban rate
 * are never compared as raw numbers and outliers cannot dominate. Missing / NaN / non-positive values score 0.
 *
 * demand      (0..1): how contested the hero is = 0.6*max(ban,pick) + 0.4*min(ban,pick). Both high beats one high,
 *                     and pick rate alone (low ban rate) still counts.
 * reliability (0..1): small samples shrink the signal; matches <= 0 / missing = unknown = trusted (same rule as recommendPicks).
 *
 * Tier and win rate are deliberately NOT part of this: recommendPicks / ai.ts already score them, so adding them here
 * would count the same information twice.
 */

export interface MetaStat {
  banRate?: number | null;
  pickRate?: number | null;
  winRate?: number | null;
  tier?: string | null;
  matches?: number | null;
}

export interface MetaScore {
  demand: number;
  reliability: number;
  /** Percentile of the ban rate / pick rate inside the pool (0..1). */
  ban: number;
  pick: number;
}

export const MIN_RELIABLE_MATCHES = 100;
/** Max points a fully contested, reliable hero adds to a pick score (counter advantage is 3-5, synergy 1.5, tier S+ 2.5). */
export const META_PICK_POINTS = 1.5;

const ZERO: MetaScore = { demand: 0, reliability: 0, ban: 0, pick: 0 };
const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Percentile of v in an ascending array (ties count half). Non-positive = 0. */
function percentile(sorted: number[], v: number): number {
  if (v <= 0 || sorted.length === 0) return 0;
  let less = 0;
  let equal = 0;
  for (const x of sorted) {
    if (x < v) less++;
    else if (x === v) equal++;
    else break;
  }
  return (less + equal / 2) / sorted.length;
}

/** Build once per decision, then call the returned scorer inside candidate loops. Pass only heroes that have stats. */
export function buildMetaScorer(pool: MetaStat[]): (stat: MetaStat | undefined | null) => MetaScore {
  const asc = (f: (s: MetaStat) => number) => pool.map(f).sort((a, b) => a - b);
  const bans = asc((s) => num(s.banRate));
  const picks = asc((s) => num(s.pickRate));
  return (stat) => {
    if (!stat) return ZERO;
    const ban = percentile(bans, num(stat.banRate));
    const pick = percentile(picks, num(stat.pickRate));
    const m = num(stat.matches);
    return {
      demand: clamp01(0.6 * Math.max(ban, pick) + 0.4 * Math.min(ban, pick)),
      reliability: m > 0 ? clamp01(m / MIN_RELIABLE_MATCHES) : 1,
      ban,
      pick,
    };
  };
}

/** Points added to a pick score for a hero that is contested and still available. 0..META_PICK_POINTS. */
export const metaPickBonus = (s: MetaScore) => META_PICK_POINTS * s.demand * s.reliability;
