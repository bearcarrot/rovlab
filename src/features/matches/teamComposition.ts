import type { HeroSummary } from "../../types/hero";
import type { MatchRecord, TeamSide } from "../../types/match";

/** Resolve scoreboard hero IDs against the already-loaded Game Data; never guess from OCR display text. */
export function buildMatchTeams(match: MatchRecord, heroById: Map<string, HeroSummary>) {
  const enemySide: TeamSide = match.myTeam === "blue" ? "red" : "blue";
  const toTeam = (side: TeamSide) => match.players
    .filter((player) => player.team === side)
    .map((player) => player.heroId ? heroById.get(player.heroId) ?? null : null);
  const mine = toTeam(match.myTeam);
  const enemy = toTeam(enemySide);
  if (!mine.some(Boolean) && !enemy.some(Boolean)) return null;
  return { mine, enemy };
}
