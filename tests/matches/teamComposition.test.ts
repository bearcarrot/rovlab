import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMatchTeams } from "../../src/features/matches/teamComposition.ts";
import type { MatchRecord } from "../../src/types/match.ts";

const hero = (id: string, role: string, phase?: string) => ({
  id, slug: id, name: id, nameTh: id, role, lane: "mid", difficulty: "easy", icon: "", phase,
  stat: { hasStats: false, winRate: 0, pickRate: 0, banRate: 0, tier: "C", patch: "" },
}) as never;
const player = (team: "blue" | "red", heroId: string | null) => ({
  team, hero: heroId ?? "Unknown", heroId, kills: 0, deaths: 0, assists: 0, gold: 0, rating: 0, mvp: false, isMe: false,
});
const match = (myTeam: "blue" | "red", players: ReturnType<typeof player>[]) => ({ myTeam, players }) as unknown as MatchRecord;

test("composition uses the match owner's team as mine, not a fixed blue side", () => {
  const data = buildMatchTeams(
    match("red", [player("blue", "tank"), player("red", "mage"), player("red", "fighter")]),
    new Map([
      ["tank", hero("tank", "tank", "early")],
      ["mage", hero("mage", "mage", "late")],
      ["fighter", hero("fighter", "fighter")],
    ]),
  );
  assert.ok(data);
  assert.equal(data.mine.filter(Boolean).length, 2);
  assert.equal(data.enemy.filter(Boolean).length, 1);
  assert.equal(data.mine[0]?.id, "mage");
});

test("unknown or unmapped hero IDs are not guessed from display names", () => {
  const data = buildMatchTeams(
    match("blue", [player("blue", "missing"), player("red", null)]),
    new Map(),
  );
  assert.equal(data, null);
});
