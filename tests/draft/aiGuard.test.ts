import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { createAiGuard, draftKey, actionCount, scheduleAiAction } from "../../src/features/draft/aiGuard.ts";

// Run: node --experimental-strip-types --test tests/draft/aiGuard.test.ts
// useAiOpponent's effect is `return scheduleAiAction(...)`, so these tests drive the same code React drives,
// simulating StrictMode (mount -> cleanup -> mount) and rapid state changes with fake timers.
// What is NOT covered: the React glue itself (no jsdom / testing-library in this repo).

const game = (mine: string[] = [], enemy: string[] = []) => ({
  mine: { bans: mine, picks: [null, null, null, null, null] as (string | null)[] },
  enemy: { bans: enemy, picks: [null, null, null, null, null] as (string | null)[] },
});
const MS = 600;
const setup = () => mock.timers.enable({ apis: ["setTimeout"] });

test("guard: acts once per state, undo to the same state waits, going further back re-arms", () => {
  const g = createAiGuard();
  assert.equal(g.canAct("K", 3), true);
  g.markActed("K", 3);
  assert.equal(g.canAct("K", 3), false); // same state again (undo of the AI move, or a duplicate effect)
  assert.equal(g.canAct("K2", 4), true); // a different state
  g.markActed("K2", 4);
  assert.equal(g.canAct("K", 3), true); // went back before the last AI move: memory cleared
  g.markActed("K", 3);
  g.reset();
  assert.equal(g.canAct("K", 3), true); // toggle off/on
});

test("draftKey / actionCount", () => {
  const a = draftKey(1, game(["x"]), "mine");
  assert.equal(a, draftKey(1, game(["x"]), "mine"));
  assert.notEqual(a, draftKey(1, game(["x", "y"]), "mine"));
  assert.notEqual(a, draftKey(2, game(["x"]), "mine"));
  assert.notEqual(a, draftKey(1, game(["x"]), "enemy"));
  assert.notEqual(a, draftKey(1, game(["x"]), "mine", { mine: 1, enemy: 0 }));
  assert.equal(actionCount(game(["x"], ["y"])), 2);
  assert.equal(actionCount(game(["x"], ["y"]), { mine: 1, enemy: 1 }), 4);
});

test("StrictMode: mount -> cleanup -> mount runs the action exactly once", () => {
  setup();
  const guard = createAiGuard();
  let runs = 0;
  const mount = () =>
    scheduleAiAction({ guard, key: "K", count: 2, delayMs: MS, fresh: () => ({ key: "K", aiTurn: true }), run: () => void runs++ });
  const cancelFirst = mount();
  cancelFirst(); // StrictMode's simulated unmount
  mount();
  mock.timers.tick(MS * 3);
  assert.equal(runs, 1);
  mock.timers.reset();
});

test("leaked duplicate timers for the same state (no cleanup) still act once", () => {
  setup();
  const guard = createAiGuard();
  let runs = 0;
  const mk = () => scheduleAiAction({ guard, key: "K", count: 2, delayMs: MS, fresh: () => ({ key: "K", aiTurn: true }), run: () => void runs++ });
  mk();
  mk();
  mk();
  mock.timers.tick(MS);
  assert.equal(runs, 1);
  mock.timers.reset();
});

test("rapid state changes: only the latest state acts", () => {
  setup();
  const guard = createAiGuard();
  const acted: string[] = [];
  let current = "A";
  const sched = (key: string, count: number) =>
    scheduleAiAction({ guard, key, count, delayMs: MS, fresh: () => ({ key: current, aiTurn: true }), run: () => void acted.push(key) });
  let cancel = sched("A", 1);
  mock.timers.tick(100);
  current = "B"; cancel(); cancel = sched("B", 2);
  mock.timers.tick(100);
  current = "C"; cancel(); cancel = sched("C", 3);
  mock.timers.tick(MS);
  assert.deepEqual(acted, ["C"]);
  mock.timers.reset();
});

test("rapid changes without cleanup: a stale timer sees the newer state and does nothing", () => {
  setup();
  const guard = createAiGuard();
  const acted: string[] = [];
  let current = "A";
  scheduleAiAction({ guard, key: "A", count: 1, delayMs: MS, fresh: () => ({ key: current, aiTurn: true }), run: () => void acted.push("A") });
  current = "B";
  mock.timers.tick(MS);
  assert.deepEqual(acted, []);
  mock.timers.reset();
});

test("user turn / AI switched off at fire time: no action", () => {
  setup();
  const guard = createAiGuard();
  let runs = 0;
  let aiTurn = true;
  scheduleAiAction({ guard, key: "K", count: 1, delayMs: MS, fresh: () => ({ key: "K", aiTurn }), run: () => void runs++ });
  aiTurn = false; // user toggled the AI off (or it is no longer the enemy's turn)
  mock.timers.tick(MS);
  assert.equal(runs, 0);
  mock.timers.reset();
});

test("undo of the AI move does not make the AI replay it; a different path re-arms it", () => {
  setup();
  const guard = createAiGuard();
  let runs = 0;
  const at = (key: string, count: number) => {
    if (!guard.canAct(key, count)) return false; // what the hook checks before scheduling
    scheduleAiAction({ guard, key, count, delayMs: MS, fresh: () => ({ key, aiTurn: true }), run: () => void runs++ });
    return true;
  };
  assert.equal(at("K", 3), true);
  mock.timers.tick(MS);
  assert.equal(runs, 1); // AI acted
  assert.equal(at("K", 3), false); // user undid it: back at K, AI waits
  mock.timers.tick(MS * 5);
  assert.equal(runs, 1);
  assert.equal(at("J", 2), true); // user undid further and played a different move
  mock.timers.tick(MS);
  assert.equal(runs, 2);
  mock.timers.reset();
});
