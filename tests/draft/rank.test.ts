import { test } from "node:test";
import assert from "node:assert/strict";
import { RANK_BANS, RANK_BANS_PER_TEAM, RANK_PICK_ORDER, canBan, canPick, getRankTurn, rankAiTurn, type RankGame, type TeamKey } from "../../src/features/draft/rank.ts";

const empty = (): RankGame => ({ mine: { bans: [], picks: Array(5).fill(null) }, enemy: { bans: [], picks: Array(5).fill(null) } });
const clone = (g: RankGame): RankGame => structuredClone(g) as RankGame;
const doBan = (g: RankGame, s: string, t: TeamKey = "mine") => void (g[t].bans as string[]).push(s);
const doPick = (g: RankGame, t: TeamKey, s: string) => {
  const p = g[t].picks as (string | null)[];
  p[p.indexOf(null)] = s;
};
// 5 bans per team = 10 in total
const banAll = (g: RankGame) => {
  for (let i = 1; i <= RANK_BANS_PER_TEAM; i++) {
    doBan(g, `b${i}`, "mine");
    doBan(g, `e${i}`, "enemy");
  }
};

test("ranked can skip the entire ban phase and start picks immediately", () => {
  const g = empty();
  assert.deepEqual(getRankTurn(g, "mine", true), { kind: "pick", team: "mine", step: 0, side: "first", count: 1, left: 1, phase: 2 });
  assert.equal(rankAiTurn(getRankTurn(g, "mine", true))?.kind, "pick");
  assert.equal(getRankTurn(g, "mine").kind, "ban"); // default and competitive sequence remain unchanged
});

test("10 bans (5 per team), any order, no alternation; then picks start", () => {
  const g = empty();
  assert.deepEqual(getRankTurn(g, "mine"), { kind: "ban", made: 0, remaining: 10, enemyLeft: 5 });
  doBan(g, "b1");
  doBan(g, "e1", "enemy"); // either team can ban at any time
  doBan(g, "b2");
  assert.equal((getRankTurn(g, "mine") as any).remaining, 7);
  assert.equal(canBan(g, "mine", "b1"), false); // duplicate
  assert.equal(canPick(g, "mine", "mine", "x"), false); // no pick during bans
  for (const s of ["b3", "b4", "b5"]) doBan(g, s);
  assert.equal(canBan(g, "mine", "z1", "mine"), false); // my team already has 5
  assert.equal(canBan(g, "mine", "z1", "enemy"), true); // enemy still has slots
  for (const s of ["e2", "e3", "e4", "e5"]) doBan(g, s, "enemy");
  assert.equal(getRankTurn(g, "mine")!.kind, "pick");
  assert.equal(canBan(g, "mine", "z2"), false); // no 11th ban
  assert.equal(RANK_BANS, 10);
  assert.equal(RANK_BANS_PER_TEAM, 5);
});

for (const first of ["mine", "enemy"] as TeamKey[]) {
  test(`pick order 1-2-2-2-2-1 (first = ${first}), 5 distinct heroes each`, () => {
    const g = empty();
    banAll(g);
    const second: TeamKey = first === "mine" ? "enemy" : "mine";
    const seen: string[] = [];
    for (let i = 0; i < 10; i++) {
      const t = getRankTurn(g, first)!;
      assert.equal(t.kind, "pick");
      if (t.kind !== "pick") return;
      seen.push(t.team);
      doPick(g, t.team, `p${i}`);
    }
    const run = (arr: string[]) => arr.reduce<[string, number][]>((a, x) => (a.at(-1)?.[0] === x ? (a.at(-1)![1]++, a) : [...a, [x, 1]]), []);
    assert.deepEqual(run(seen).map(([t, n]) => `${t}${n}`), [first, second, first, second, first, second].map((t, i) => `${t}${RANK_PICK_ORDER[i]}`));
    assert.equal(getRankTurn(g, first), null); // complete
    assert.equal(canPick(g, first, first, "late"), false); // nothing after 10
    assert.equal(g.mine.picks.filter(Boolean).length, 5);
    assert.equal(g.enemy.picks.filter(Boolean).length, 5);
  });
}

test("validation: wrong team, banned hero, duplicate pick", () => {
  const g = empty();
  banAll(g);
  assert.equal(canPick(g, "mine", "enemy", "x"), false); // first pick belongs to `first`
  assert.equal(canPick(g, "mine", "mine", "b1"), false); // banned (mine)
  assert.equal(canPick(g, "mine", "mine", "e1"), false); // banned (enemy)
  doPick(g, "mine", "x");
  assert.equal(canPick(g, "mine", "enemy", "x"), false); // already picked
  assert.equal(canPick(g, "mine", "enemy", "y"), true);
});

test("turn is derived from state: undo restores the earlier turn, no stored cursor", () => {
  const g = empty();
  banAll(g);
  doPick(g, "mine", "p0");
  const before = clone(g);
  doPick(g, "enemy", "p1");
  assert.equal((getRankTurn(g, "mine") as any).left, 1);
  const undone = before; // undo = previous state object
  const t = getRankTurn(undone, "mine") as any;
  assert.deepEqual([t.team, t.step, t.left], ["enemy", 1, 2]);
  assert.deepEqual(getRankTurn(empty(), "mine"), { kind: "ban", made: 0, remaining: 10, enemyLeft: 5 }); // reset
});

test("AI phase mapping: first five picks = 2, last five = 4", () => {
  const g = empty();
  banAll(g);
  const phases: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t = getRankTurn(g, "mine") as any;
    phases.push(t.phase);
    doPick(g, t.team, `p${i}`);
  }
  assert.deepEqual(phases, [2, 2, 2, 2, 2, 4, 4, 4, 4, 4]);
});

test("AI turn: bans for the enemy (5) in the ban phase, idle once full, then enemy-only picks 1-2-2-2-2-1", () => {
  for (const first of ["mine", "enemy"] as TeamKey[]) {
    const g = empty();
    // ban phase: the AI acts while the enemy has free ban slots, using the ban-rate phase (1), counting down
    for (let i = 0; i < RANK_BANS_PER_TEAM; i++) {
      const ai = rankAiTurn(getRankTurn(g, first))!;
      assert.deepEqual([ai.kind, ai.team, ai.phase, ai.left], ["ban", "enemy", 1, RANK_BANS_PER_TEAM - i]);
      doBan(g, `e${i}`, "enemy");
    }
    // enemy bans are full but the user has not finished banning: the AI waits
    assert.equal(rankAiTurn(getRankTurn(g, first)), null);
    for (let i = 0; i < RANK_BANS_PER_TEAM; i++) doBan(g, `b${i}`, "mine");
    let enemyActs = 0;
    for (let i = 0; i < 10; i++) {
      const rt = getRankTurn(g, first)!;
      const ai = rankAiTurn(rt)!;
      assert.equal(ai.kind, "pick");
      assert.equal(ai.team, rt.kind === "pick" ? rt.team : "x");
      if (ai.team === "enemy") enemyActs++;
      doPick(g, ai.team, `p${i}`);
    }
    assert.equal(enemyActs, 5);
    assert.equal(rankAiTurn(getRankTurn(g, first)), null); // complete: AI idle
  }
});
