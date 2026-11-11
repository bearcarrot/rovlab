import type { HeroSummary } from "@/types/hero";
import type { DraftRelations, CounterStrength } from "@/services/draft";

type Team = (HeroSummary | null)[];
const COUNTER_WEIGHT: Record<CounterStrength, number> = { best: 1, good: 0.65, situational: 0.35 };
const MIN_MATCHES = 100;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function teamStrength(team: HeroSummary[]): number {
  const stats = team.filter((hero) => hero.stat.hasStats && (hero.stat.matches === 0 || hero.stat.matches >= MIN_MATCHES));
  if (stats.length === 0) return 0;
  const tierScore: Record<string, number> = { "S+": 0.7, S: 0.5, A: 0.2, B: -0.1, C: -0.3 };
  return stats.reduce((sum, hero) => {
    const winRateScore = clamp((hero.stat.winRate - 50) * 0.12, -1.8, 1.8);
    return sum + winRateScore + (tierScore[hero.stat.tier] ?? 0);
  }, 0) / stats.length;
}

/** Indicative heuristic from already-loaded stats and relations; not a validated match win rate. */
export function estimateDraftWinProbability(
  myTeam: Team,
  enemyTeam: Team,
  relations: DraftRelations = { counters: [], synergies: [] }
): number | null {
  if (myTeam.length !== 5 || enemyTeam.length !== 5 || myTeam.some((h) => !h) || enemyTeam.some((h) => !h)) return null;
  const mine = myTeam as HeroSummary[];
  const enemies = enemyTeam as HeroSummary[];

  let matchupAdvantage = 0;
  for (const hero of mine) for (const enemy of enemies) for (const relation of relations.counters) {
    if (relation.victimId === enemy.id && relation.counterId === hero.id) matchupAdvantage += COUNTER_WEIGHT[relation.strength] ?? 0;
    else if (relation.victimId === hero.id && relation.counterId === enemy.id) matchupAdvantage -= COUNTER_WEIGHT[relation.strength] ?? 0;
  }
  matchupAdvantage = clamp(matchupAdvantage, -3, 3);

  const hasSynergy = (a: HeroSummary, b: HeroSummary) => relations.synergies.some(
    (r) => (r.heroId === a.id && r.partnerId === b.id) || (r.heroId === b.id && r.partnerId === a.id)
  );
  let synergyAdvantage = 0;
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
    if (hasSynergy(mine[i], mine[j])) synergyAdvantage += 0.3;
    if (hasSynergy(enemies[i], enemies[j])) synergyAdvantage -= 0.3;
  }
  synergyAdvantage = clamp(synergyAdvantage, -2, 2);

  const rawAdvantage = teamStrength(mine) - teamStrength(enemies) + matchupAdvantage + synergyAdvantage;
  return Math.round(clamp(50 + rawAdvantage * 3, 35, 65));
}
