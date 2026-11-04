/**
 * Shared meta-priority for AI Ban/Pick decisions.
 * Pure + deterministic: no I/O, reuses already-loaded hero stats.
 *
 * Rates are percentiles inside the current candidate pool (0..1), so a 3% pick rate
 * and a 30% ban rate are never compared as raw numbers, and outliers cannot dominate.
 *
 * demand   (0..1): how contested the hero is. Mostly the stronger of ban/pick, plus a
 *                  bonus when both are high. Pick rate alone still counts (low ban rate).
 * strength (0..1): tier + win rate. NOT demand: callers that already score tier/winrate
 *                  should add only `demand` to avoid double counting.
 * priority (0..1): reliability * (0.6 * demand + 0.4 * strength).
 * reliability     : shrinks the score for small samples; missing sample size = trusted.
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
  strength: number;
  priority: number;
}

export const MIN_RELIABLE_MATCHES = 100;

const TIER_SCORE: Record<string, number> = { 'S+': 1, S: 0.8, A: 0.6, B: 0.4, C: 0.2, D: 0 };

const clamp01 = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);
const num = (v: number | null | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Percentile of v in the sorted ascending array (ties count half). Non-positive = 0. */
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

/** Build once per decision, then call the returned scorer inside candidate loops. */
export function buildMetaScorer(pool: MetaStat[]): (stat: MetaStat | undefined | null) => MetaScore {
  const asc = (f: (s: MetaStat) => number) => pool.map(f).sort((a, b) => a - b);
  const bans = asc((s) => num(s.banRate));
  const picks = asc((s) => num(s.pickRate));
  const wins = asc((s) => num(s.winRate));

  return (stat) => {
    if (!stat) return { demand: 0, strength: 0, priority: 0 };
    const b = percentile(bans, num(stat.banRate));
    const p = percentile(picks, num(stat.pickRate));
    const demand = clamp01(0.6 * Math.max(b, p) + 0.4 * Math.min(b, p));
    const tier = TIER_SCORE[stat.tier ?? ''] ?? 0;
    const strength = clamp01(0.6 * tier + 0.4 * percentile(wins, num(stat.winRate)));
    const m = stat.matches;
    const reliability = typeof m === 'number' && Number.isFinite(m) ? clamp01(m / MIN_RELIABLE_MATCHES) : 1;
    return { demand, strength, priority: reliability * (0.6 * demand + 0.4 * strength) };
  };
}
