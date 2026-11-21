import { test } from "node:test";
import assert from "node:assert/strict";
import type { MatchRecord } from "../../src/types/match.ts";
import { filterMatchHistory, matchHistoryHeroOptions } from "../../src/features/matches/historyFilters.ts";

const match = (id: string, over: Partial<MatchRecord> = {}): MatchRecord => ({
  id, result: "victory", scoreBlue: 10, scoreRed: 4, durationSec: 900,
  playedAt: "2026-11-20T10:00:00", myTeam: "blue", myHeroId: "hero-a", myHeroName: "Hero A",
  kills: 4, deaths: 2, assists: 6, gold: 12000, rating: 9.5, mvp: false,
  myItems: [], players: [], ocrEdited: false, createdAt: "2026-11-20T10:15:00Z", ...over,
});

const rows = [
  match("1", { result: "victory", myHeroId: "hero-a", myHeroName: "Hero A", playedAt: "2026-11-20T10:00:00" }),
  match("2", { result: "defeat", myHeroId: "hero-b", myHeroName: "Hero B", playedAt: "2026-11-19T10:00:00" }),
  match("3", { result: "victory", myHeroId: "hero-a", myHeroName: "Hero A", playedAt: "2026-11-18T10:00:00" }),
  match("4", { myHeroId: null, playedAt: "2026-11-17T10:00:00" }),
];

test("history filters combine result and hero using only the supplied rows", () => {
  assert.deepEqual(filterMatchHistory(rows, { result: "victory", heroId: "hero-a", fromDate: "", toDate: "" }).map((m) => m.id), ["1", "3"]);
});

test("date bounds are inclusive and filter by the recorded scoreboard date", () => {
  assert.deepEqual(filterMatchHistory(rows, { result: "all", heroId: "all", fromDate: "2026-11-18", toDate: "2026-11-19" }).map((m) => m.id), ["2", "3"]);
});

test("hero options are distinct, alphabetical and omit rows without a resolved hero id", () => {
  assert.deepEqual(matchHistoryHeroOptions(rows), [["hero-a", "Hero A"], ["hero-b", "Hero B"]]);
});

test("filters do not mutate the loaded history", () => {
  const before = [...rows];
  filterMatchHistory(rows, { result: "defeat", heroId: "all", fromDate: "", toDate: "" });
  assert.deepEqual(rows, before);
});
