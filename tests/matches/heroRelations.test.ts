import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMatchHeroRelations, type MatchDraftRelations } from "../../src/features/matches/heroRelations.ts";
import type { MatchRecord } from "../../src/types/match.ts";

const hero = (id: string) => ({ id, slug: id, name: id, nameTh: id }) as never;
const player = (team: "blue" | "red", heroId: string | null) => ({ team, heroId });
const match = (myTeam: "blue" | "red", players: ReturnType<typeof player>[]) => ({ myTeam, players }) as unknown as MatchRecord;

const relations: MatchDraftRelations = {
  counters: [
    { victimId: "enemy", counterId: "ally", strength: "best", reason: "ชนะทาง", laneTip: "" },
    { victimId: "ally2", counterId: "enemy", strength: "good", reason: "ถูกแก้ทาง", laneTip: "" },
  ],
  synergies: [{ heroId: "ally2", partnerId: "ally", reason: "คอมโบทีม" }],
};

test("curated counter directions and team synergy use the match owner's side", () => {
  const out = buildMatchHeroRelations(
    match("red", [player("red", "ally"), player("red", "ally2"), player("blue", "enemy")]),
    new Map([["ally", hero("ally")], ["ally2", hero("ally2")], ["enemy", hero("enemy")]]),
    relations,
  );
  assert.deepEqual(out.counters.map((row) => [row.ally, row.enemy, row.direction]), [
    ["ally", "enemy", "advantage"],
    ["ally2", "enemy", "disadvantage"],
  ]);
  assert.deepEqual(out.synergies.map((row) => [row.first, row.second, row.reason]), [["ally", "ally2", "คอมโบทีม"]]);
});

test("unknown hero IDs are skipped and no lane matchup is inferred", () => {
  const out = buildMatchHeroRelations(
    match("blue", [player("blue", "missing"), player("red", "enemy")]),
    new Map([["enemy", hero("enemy")]]),
    relations,
  );
  assert.deepEqual(out, { counters: [], synergies: [] });
});
