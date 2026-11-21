import type { HeroSummary } from "../../types/hero";
import type { MatchRecord } from "../../types/match";

export interface MatchDraftRelations {
  counters: { victimId: string; counterId: string; strength: "best" | "good" | "situational"; reason: string; laneTip: string }[];
  synergies: { heroId: string; partnerId: string; reason: string }[];
}

export interface MatchCounterRelation {
  ally: string;
  enemy: string;
  direction: "advantage" | "disadvantage";
  strength: "best" | "good" | "situational";
  reason: string;
}

export interface MatchSynergyRelation {
  first: string;
  second: string;
  reason: string;
}

/** Use only already-cached curated Hero Data; no Match or Supabase query is made here. */
export function buildMatchHeroRelations(
  match: MatchRecord,
  heroById: Map<string, HeroSummary>,
  relations: MatchDraftRelations,
) {
  const mine = match.players
    .filter((player) => player.team === match.myTeam && player.heroId)
    .map((player) => heroById.get(player.heroId!))
    .filter((hero): hero is HeroSummary => !!hero);
  const enemySide = match.myTeam === "blue" ? "red" : "blue";
  const enemies = match.players
    .filter((player) => player.team === enemySide && player.heroId)
    .map((player) => heroById.get(player.heroId!))
    .filter((hero): hero is HeroSummary => !!hero);

  const counterByPair = new Map(relations.counters.map((row) => [`${row.victimId}>${row.counterId}`, row]));
  const counters: MatchCounterRelation[] = [];
  for (const ally of mine) {
    for (const enemy of enemies) {
      const advantage = counterByPair.get(`${enemy.id}>${ally.id}`);
      const disadvantage = counterByPair.get(`${ally.id}>${enemy.id}`);
      if (advantage) counters.push({ ally: ally.nameTh, enemy: enemy.nameTh, direction: "advantage", strength: advantage.strength, reason: advantage.reason });
      if (disadvantage) counters.push({ ally: ally.nameTh, enemy: enemy.nameTh, direction: "disadvantage", strength: disadvantage.strength, reason: disadvantage.reason });
    }
  }

  const synergyByPair = new Map<string, string>();
  for (const row of relations.synergies) {
    const key = [row.heroId, row.partnerId].sort().join("|");
    if (!synergyByPair.has(key) || (!synergyByPair.get(key) && row.reason)) synergyByPair.set(key, row.reason);
  }
  const synergies: MatchSynergyRelation[] = [];
  for (let i = 0; i < mine.length; i++) {
    for (let j = i + 1; j < mine.length; j++) {
      const first = mine[i];
      const second = mine[j];
      const reason = synergyByPair.get([first.id, second.id].sort().join("|"));
      if (reason !== undefined) synergies.push({ first: first.nameTh, second: second.nameTh, reason });
    }
  }

  return { counters, synergies };
}
