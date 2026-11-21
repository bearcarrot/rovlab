import type { MatchRecord } from "@/types/match";

export type HistoryResultFilter = "all" | "victory" | "defeat";
export interface MatchHistoryFilters {
  result: HistoryResultFilter;
  heroId: string;
  fromDate: string;
  toDate: string;
}

/** Filter only the match rows already loaded in memory; never fetches data. */
export function filterMatchHistory(matches: readonly MatchRecord[], filters: MatchHistoryFilters): MatchRecord[] {
  return matches.filter((match) => {
    if (filters.result !== "all" && match.result !== filters.result) return false;
    if (filters.heroId !== "all" && match.myHeroId !== filters.heroId) return false;
    const date = match.playedAt.slice(0, 10);
    if (filters.fromDate && date < filters.fromDate) return false;
    if (filters.toDate && date > filters.toDate) return false;
    return true;
  });
}

/** Distinct hero choices represented in the loaded history, with no additional catalogue request. */
export function matchHistoryHeroOptions(matches: readonly MatchRecord[]): [string, string][] {
  const unique = new Map<string, string>();
  for (const match of matches) {
    if (match.myHeroId) unique.set(match.myHeroId, match.myHeroName);
  }
  return [...unique].sort((a, b) => a[1].localeCompare(b[1]));
}
