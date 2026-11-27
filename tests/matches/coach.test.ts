import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_INSIGHTS,
  MIN_HERO_GAMES,
  SESSION_GAP_MIN,
  buildCoachInsights,
  byEndPhase,
  endPhase,
  formReport,
  mergeInsights,
  myDeathRate,
  opponentHeroes,
  opponentHighlights,
  teamShare,
  winLossSplit,
  type Insight,
} from "../../src/features/matches/stats.ts";

// Run: node --experimental-strip-types --test tests/matches/coach.test.ts  (Node >= 22.6, no extra deps)
let seq = 0;
// one match every 30 minutes by default (back-to-back), starting 2026-10-01 18:00 local time
const at = (i: number, stepMin = 30) => {
  const d = new Date(2026, 9, 1, 18, 0, 0);
  d.setMinutes(d.getMinutes() + i * stepMin);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:00`;
};
const mate = (o: Record<string, unknown> = {}) =>
  ({ team: "blue", hero: "Mate", heroId: null, kills: 2, deaths: 2, assists: 4, gold: 8000, rating: 8, mvp: false, isMe: false, ...o }) as never;
const enemy = (heroId: string | null, o: Record<string, unknown> = {}) =>
  ({ team: "red", hero: heroId ? `Hero ${heroId}` : "???", heroId, kills: 2, deaths: 2, assists: 2, gold: 8000, rating: 8, mvp: false, isMe: false, ...o }) as never;
const fullTeam = (mateDeaths = 2, mateGold = 8000) => Array.from({ length: 4 }, () => mate({ deaths: mateDeaths, gold: mateGold }));
const mk = (o: Record<string, unknown> = {}) =>
  ({
    id: `c${seq++}`, result: "victory", scoreBlue: 20, scoreRed: 10, durationSec: 900, playedAt: at(0), myTeam: "blue",
    myHeroId: "h1", myHeroName: "Zata", kills: 5, deaths: 2, assists: 5, gold: 8000, rating: 10, mvp: false,
    players: fullTeam(), ocrEdited: false, createdAt: at(0), ...o,
  }) as never;
const series = (n: number, f: (i: number) => Record<string, unknown> = () => ({}), stepMin = 30) =>
  Array.from({ length: n }, (_, i) => mk({ playedAt: at(i, stepMin), ...f(i) }));
const ids = (xs: Insight[]) => xs.map((i) => i.id);

test("end phase uses the project's boundaries on the printed length only", () => {
  assert.equal(endPhase(0), null);
  assert.equal(endPhase(Number.NaN), null);
  assert.equal(endPhase(599), "early");
  assert.equal(endPhase(600), "mid");
  assert.equal(endPhase(1199), "mid");
  assert.equal(endPhase(1200), "late");
});

test("team share is pooled over complete teams and skips incomplete or unreadable rows", () => {
  // me 4 deaths, mates 4 x 1 = 4 -> 50% of deaths; me 8000 of 40000 gold -> 20%
  const ms = series(3, () => ({ deaths: 4, players: fullTeam(1, 8000) }));
  const s = teamShare(ms)!;
  assert.equal(s.games, 3);
  assert.equal(s.deaths, 0.5);
  assert.equal(s.gold, 0.2);
  // a team with only 3 teammate rows or a NaN does not count -> below the minimum
  const broken = [...series(2), mk({ players: fullTeam().slice(0, 3) }), mk({ players: [...fullTeam().slice(0, 3), mate({ gold: Number.NaN })] })];
  assert.equal(teamShare(broken), null);
  // pooled, not averaged: one 1-of-1 game does not count as 100%
  const pooled = teamShare([mk({ deaths: 1, players: fullTeam(0) }), ...series(2, () => ({ deaths: 2, players: fullTeam(2) }))])!;
  assert.equal(pooled.deaths, (1 + 2 + 2) / (1 + 10 + 10));
  // no team deaths at all -> no share, not 0%
  assert.equal(teamShare(series(3, () => ({ deaths: 0, players: fullTeam(0) })))!.deaths, null);
});

test("own death rate needs a readable length", () => {
  assert.equal(myDeathRate(series(3, () => ({ deaths: 4, durationSec: 1200 })))!.value, 2);
  assert.equal(myDeathRate(series(3, (i) => ({ durationSec: i === 0 ? 900 : 0 }))), null);
});

test("win/loss split needs enough of both and measures each side separately", () => {
  assert.equal(winLossSplit(series(5)), null);
  assert.equal(winLossSplit(series(5, (i) => ({ result: i < 2 ? "defeat" : "victory" }))), null);
  const ms = series(6, (i) =>
    i < 3 ? { result: "victory", deaths: 2, players: fullTeam(2) } : { result: "defeat", deaths: 8, players: fullTeam(2), durationSec: 1500 }
  );
  const s = winLossSplit(ms)!;
  assert.equal(s.wins.games, 3);
  assert.equal(s.losses.games, 3);
  assert.equal(s.wins.deathShare, 0.2);
  assert.equal(s.losses.deathShare, 0.5);
  assert.equal(s.losses.avgDurationSec, 1500);
  assert.equal(s.losses.avgDeaths, 8);
});

test("end-phase lines count every phase, hide rates under the minimum and leave unreadable lengths out", () => {
  const ms = [...series(4, () => ({ durationSec: 900 })), ...series(2, () => ({ durationSec: 1300, result: "defeat" })), mk({ durationSec: 0 })];
  const { lines, unknown } = byEndPhase(ms);
  assert.deepEqual(lines.map((l) => [l.phase, l.games]), [["early", 0], ["mid", 4], ["late", 2]]);
  assert.equal(lines[1].winRate, 1);
  assert.equal(lines[2].winRate, null); // 2 games: count shown, no rate
  assert.equal(unknown, 1);
});

test("form: streaks in play order and back-to-back pairs within the session gap only", () => {
  // W W L L L, 30 minutes apart
  const ms = series(5, (i) => ({ result: i < 2 ? "victory" : "defeat" }));
  const input = JSON.stringify(ms);
  const f = formReport([...ms].reverse())!; // order of the input does not matter
  assert.deepEqual(f.recent, ["victory", "victory", "defeat", "defeat", "defeat"]);
  assert.deepEqual(f.current, { result: "defeat", length: 3 });
  assert.equal(f.longestWin, 2);
  assert.equal(f.longestLoss, 3);
  assert.deepEqual(f.afterWin, { games: 2, wins: 1 }); // W->W, W->L
  assert.deepEqual(f.afterLoss, { games: 2, wins: 0 }); // L->L, L->L
  assert.equal(JSON.stringify(ms), input);
  // more than SESSION_GAP_MIN apart -> not back-to-back
  const apart = formReport(series(5, () => ({}), SESSION_GAP_MIN + 1))!;
  assert.deepEqual(apart.afterWin, { games: 0, wins: 0 });
  // an unreadable time breaks the pair instead of being guessed
  const broken = formReport([mk({ playedAt: at(0) }), mk({ playedAt: "garbage" }), mk({ playedAt: at(1) })])!;
  assert.equal(broken.afterWin.games, 1);
  assert.equal(formReport([]), null);
});

test("opponents: Game Data ids only, once per match, never my own team", () => {
  const ms = [
    mk({ players: [...fullTeam(), mate({ heroId: "ally" }), enemy("e1"), enemy("e1"), enemy(null), enemy("e2")] }),
    mk({ result: "defeat", players: [...fullTeam(), enemy("e1")] }),
  ];
  const lines = opponentHeroes(ms);
  assert.deepEqual(lines.map((l) => [l.heroId, l.games, l.wins]), [["e1", 2, 1], ["e2", 1, 1]]);
});

test("opponent highlights need MIN_HERO_GAMES sightings and compare with the overall win rate", () => {
  const n = MIN_HERO_GAMES;
  // e1 in n losses; e2 in n wins; e3 only in 2 games
  const ms = [
    ...series(n, () => ({ result: "defeat", players: [...fullTeam(), enemy("e1")] })),
    ...series(n, () => ({ result: "victory", players: [...fullTeam(), enemy("e2")] })),
    ...series(2, () => ({ players: [...fullTeam(), enemy("e3")] })),
  ];
  const h = opponentHighlights(ms);
  assert.deepEqual(h.tough.map((o) => o.heroId), ["e1"]);
  assert.deepEqual(h.easy.map((o) => o.heroId), ["e2"]);
});

test("coach insights: nothing from too little data", () => {
  assert.deepEqual(buildCoachInsights(series(2, () => ({ result: "defeat" }))), []);
});

test("coach insight: share of team deaths in lost games, with its sample and the 20% reference", () => {
  const ms = series(8, (i) =>
    i % 2 === 0 ? { result: "victory", deaths: 2, players: fullTeam(2) } : { result: "defeat", deaths: 6, players: fullTeam(3) }
  ).map((m, i) => ({ ...(m as object), playedAt: at(i, 120) }) as never); // spread out: no back-to-back pairs
  const out = buildCoachInsights(ms);
  const share = out.find((i) => i.id === "loss-death-share")!;
  assert.ok(share);
  assert.ok(share.detail.includes("33%")); // 6 of 18
  assert.ok(share.detail.includes("20%"));
  assert.ok(share.detail.includes("แพ้ 4 เกม"));
  assert.ok(share.suggestion);
});

test("coach insight: late games vs mid games, worded as game length only", () => {
  const ms = [
    ...series(5, () => ({ durationSec: 900, result: "victory" }), 120),
    ...series(5, (i) => ({ durationSec: 1400, result: i === 0 ? "victory" : "defeat", playedAt: at(100 + i, 120) })),
  ];
  const late = buildCoachInsights(ms).find((i) => i.id === "late-game-low")!;
  assert.ok(late);
  assert.ok(late.detail.includes("ชนะ 1 จาก 5 เกม"));
  assert.ok(late.detail.includes("ไม่ได้บอกว่าเกิดอะไรขึ้นในช่วงนั้น"));
  // fewer than MIN_COMPARE_GAMES late games -> no call
  assert.equal(buildCoachInsights(ms.slice(0, 9)).some((i) => i.id.startsWith("late-game")), false);
});

test("coach insight: right after a loss vs right after a win, from the time-only sequence", () => {
  // pairs: W->W x5, L->L x5 (back-to-back blocks, 2 hours between blocks)
  const block = (start: number, result: string, n: number) => series(n, () => ({ result }), 30).map((m, i) => ({ ...(m as object), playedAt: at(start * 4 + i, 30) }) as never);
  const ms = [...block(0, "victory", 6), ...block(10, "defeat", 6)];
  const out = buildCoachInsights(ms);
  const after = out.find((i) => i.id === "after-loss")!;
  assert.ok(after);
  assert.ok(after.detail.includes(`${SESSION_GAP_MIN} นาที`));
  assert.ok(after.detail.includes("ชนะ 0 จาก 5 เกม"));
  assert.ok(out.some((i) => i.id === "loss-streak"));
  // the hero-filtered list is not used for the sequence
  const filteredOnly = buildCoachInsights(ms.slice(0, 6), ms);
  assert.ok(filteredOnly.some((i) => i.id === "after-loss"));
});

test("coach insight: the enemy hero lost to most, with the not-same-lane note and the Game Data name", () => {
  const n = MIN_HERO_GAMES;
  const ms = [
    ...series(n, () => ({ result: "defeat", players: [...fullTeam(), enemy("e1")] }), 120),
    ...series(n, (i) => ({ result: "victory", players: [...fullTeam(), enemy("e2")], playedAt: at(100 + i, 120) })),
  ];
  const out = buildCoachInsights(ms, ms, (id) => (id === "e1" ? "Tulen" : undefined));
  const e = out.find((i) => i.id === "enemy-e1")!;
  assert.ok(e);
  assert.ok(e.title.includes("Tulen"));
  assert.ok(e.detail.includes("ไม่ได้ระบุว่าเจอกันในเลนเดียวกัน"));
});

test("merged insight list: warnings first, capped", () => {
  const w = (id: string): Insight => ({ id, tone: "warn", title: id, detail: "" });
  const g = (id: string): Insight => ({ id, tone: "good", title: id, detail: "" });
  const merged = mergeInsights([g("a"), w("b")], [g("c"), w("d"), w("e"), w("f"), w("g"), w("h")]);
  assert.equal(merged.length, MAX_INSIGHTS);
  assert.deepEqual(ids(merged), ["b", "d", "e", "f", "g", "h"]);
  assert.deepEqual(ids(mergeInsights([g("a")], [w("d")])), ["d", "a"]);
});

test("every insight carries a short headline metric for the card; the full sentence stays in detail", () => {
  const n = MIN_HERO_GAMES;
  const ms = [
    ...series(n, () => ({ result: "defeat", deaths: 8, durationSec: 1400, players: [...fullTeam(1), enemy("e1")] })),
    ...series(n, (i) => ({ result: "victory", deaths: 1, players: [...fullTeam(3), enemy("e2")], playedAt: at(100 + i, 120) })),
  ];
  const out = buildCoachInsights(ms);
  assert.ok(out.length >= 2);
  for (const i of out) {
    assert.ok(i.metric && i.metric.length <= 40, `${i.id}: ${i.metric}`);
    assert.ok(i.detail.length > i.metric!.length);
  }
});
