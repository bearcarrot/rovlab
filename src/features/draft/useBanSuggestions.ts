import { useState } from "react";
import { heroLanes } from "@/lib/heroPositions";
import { useRank } from "@/lib/rank";
import type { HeroSummary } from "@/types/hero";
import { decide } from "./ai";
import { aiMinMatches } from "./aiPlan";
import { indexRelations, recommendPicks } from "./analyzeTeam";
import { getAvailableHeroes, type TeamKey } from "./series";
import type { DraftSessionApi } from "./useDraftSession";

type RecCtx = NonNullable<Parameters<typeof recommendPicks>[2]>;

const SUGGEST_COUNT = 3;

interface Input {
  ds: DraftSessionApi;
  heroes: HeroSummary[];
  bySlug: Map<string, HeroSummary>;
  relations: RecCtx["relations"];
  kits: RecCtx["kits"];
  /** Page `epoch`: changes when a draft is started/loaded. */
  epoch: number;
  /** Non-null only while it is the user's legal ban turn. */
  target: { phase: 1 | 3 } | null;
}

/**
 * Manual ban suggestions for the user's team, shown under the [+ แบน] button. Reuses the deterministic Draft AI ban scoring
 * with data the page already loaded: no requests, nothing runs until `suggest()` is called. Suggestions disappear as soon as
 * the draft changes (different bans/picks or a new draft) or the turn is no longer the user's.
 */
export function useBanSuggestions({ ds, heroes, bySlug, relations, kits, epoch, target }: Input) {
  const rank = useRank();
  const [state, setState] = useState<{ epoch: number; key: string; slugs: string[] } | null>(null);
  const { game } = ds;
  const draftKey = [game.mine.bans.join(","), game.enemy.bans.join(","), game.mine.picks.join(","), game.enemy.picks.join(",")].join("|");

  const suggest = () => {
    if (!target) return;
    const slots = (team: TeamKey) => game[team].picks.map((slug) => (slug ? bySlug.get(slug) ?? null : null));
    const pool = { heroes, series: ds.series, gameNumber: ds.gameNumber };
    const rel = indexRelations(relations);
    const d = decide(
      {
        kind: "ban",
        phase: target.phase,
        me: slots("enemy"),
        foe: slots("mine"),
        pool: getAvailableHeroes({ ...pool, team: "enemy" }),
        foePool: getAvailableHeroes({ ...pool, team: "mine" }),
        foeBans: game.mine.bans.map((slug) => bySlug.get(slug)).filter((h): h is HeroSummary => !!h),
        minMatches: aiMinMatches(rank),
        banAlternatives: SUGGEST_COUNT,
      },
      {
        recommend: (team, candidates, ctx) =>
          recommendPicks(team, candidates, {
            enemyTeam: ctx.enemyTeam,
            relations,
            kits,
            limit: ctx.limit,
            opponentPool: ctx.opponentPool,
          }),
        lanesOf: heroLanes,
        counterLevel: (victim, counter) => rel.counterOf.get(`${victim.id}>${counter.id}`)?.strength ?? null,
        hasSynergy: (a, b) => rel.synergy.has(`${a.id}|${b.id}`),
      }
    );
    setState(d?.alternatives?.length ? { epoch, key: draftKey, slugs: d.alternatives.map((a) => a.slug) } : null);
  };

  /** Bans the hero for the user's team. Returns true when the ban was applied (false = not legal right now). */
  const apply = (slug: string): boolean => {
    if (!target) return false;
    const legal = getAvailableHeroes({ heroes, series: ds.series, gameNumber: ds.gameNumber, team: "mine" });
    if (!legal.some((h) => h.slug === slug)) return false;
    ds.addBan("mine", slug);
    setState(null);
    return true;
  };

  const suggestions =
    target && state?.epoch === epoch && state.key === draftKey
      ? state.slugs.map((s) => bySlug.get(s)).filter((h): h is HeroSummary => !!h)
      : [];

  return { suggestions, suggest, apply };
}
