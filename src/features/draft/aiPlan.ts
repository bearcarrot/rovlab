// Small pure helpers for wiring the AI opponent into the page. No imports that need resolving at runtime, so the repo test runner
// (node --experimental-strip-types) can load this file; anything that lives in series.ts is injected by the caller.

/** Later games of the series in which a hero the AI team picks NOW would be restricted for that team (Global Ban Pick). */
export function countFutureRestricted(isRuleActive: (gameNumber: number) => boolean, gameNumber: number, totalGames: number): number {
  let n = 0;
  for (let g = gameNumber + 1; g <= totalGames; g++) if (isRuleActive(g)) n++;
  return n;
}

/**
 * Sample-size floor for the AI's ban-rate / win-rate shrinkage.
 * Pro: `matches` is a pick count, not a match count, so a floor would shrink real data towards 0: use 0 (= never shrink).
 * hasStats=false (no row) is handled separately in ai.ts and is never treated as a real 0.
 */
export const AI_MIN_MATCHES = 100;
export const aiMinMatches = (rank: "all" | "high" | "pro"): number => (rank === "pro" ? 0 : AI_MIN_MATCHES);

export interface Progress {
  game: number;
  count: number;
}

/** The draft moved BACKWARDS inside the same game (undo, reset game). Switching game is not backwards. */
export function isBackwards(prev: Progress | null, cur: Progress): boolean {
  return prev !== null && prev.game === cur.game && cur.count < prev.count;
}
