import { test } from "node:test";
import assert from "node:assert/strict";
import {
  HISTORY_LIMIT,
  MAX_HEROES_PER_TEAM,
  MAX_STEPS,
  addMark,
  addPath,
  addStep,
  canPlaceHero,
  canRedo,
  canUndo,
  commit,
  createHistory,
  createScenario,
  deleteStep,
  duplicateStep,
  easeInOut,
  findStep,
  interpolateHeroes,
  moveHero,
  moveMark,
  placeHero,
  playbackFrame,
  redo,
  removeHero,
  removeMark,
  replaceHero,
  resizeMark,
  removePath,
  renameScenario,
  renameStep,
  reorderStep,
  touch,
  undo,
  type HeroMarker,
  type Scenario,
  type Team,
} from "../../src/features/macro/scenario.ts";

// Run: node --experimental-strip-types --test tests/macro/scenario.test.ts
// #536 Step state: each Step keeps its own markers and no edit changes another Step.

const hero = (id: string, team: Team = "blue", x = 0.2, y = 0.3): HeroMarker => ({ id: `m-${id}`, heroId: `h-${id}`, heroSlug: `hero-${id}`, team, x, y });
const base = (): Scenario => createScenario("sc1", "Baron setup", "s1", 1000);

const two = (): Scenario => {
  let s = base();
  s = placeHero(s, "s1", hero("a", "blue", 0.2, 0.8));
  s = placeHero(s, "s1", hero("b", "red", 0.8, 0.2));
  return addStep(s, "s2");
};

test("a new scenario has one Step and a cleaned name", () => {
  const s = createScenario("sc1", "  Baron   setup  ", "s1", 5);
  assert.equal(s.name, "Baron setup");
  assert.equal(s.steps.length, 1);
  assert.deepEqual(s.steps[0], { id: "s1", name: "1", heroes: [], paths: [], marks: [] });
  assert.equal(s.createdAt, 5);
  assert.equal(touch(s, 9).updatedAt, 9);
  assert.equal(s.updatedAt, 5, "touch does not mutate");
});

test("placing, moving and removing a hero changes only that Step; the other Steps are the same objects", () => {
  let s = addStep(base(), "s2");
  const s2Before = findStep(s, "s2");
  s = placeHero(s, "s1", hero("a"));
  assert.equal(findStep(s, "s1")?.heroes.length, 1);
  assert.equal(findStep(s, "s2"), s2Before, "Step 2 untouched (same reference)");
  const moved = moveHero(s, "s1", "m-a", { x: 0.9, y: 0.1 });
  assert.deepEqual(findStep(moved, "s1")?.heroes[0], { ...hero("a"), x: 0.9, y: 0.1 });
  assert.equal(findStep(s, "s1")?.heroes[0]?.x, 0.2, "the earlier scenario was not mutated");
  assert.equal(findStep(removeHero(moved, "s1", "m-a"), "s1")?.heroes.length, 0);
});

test("moveMark moves a zone and clamps the destination without mutating the original", () => {
  const s = addMark(base(), "s1", { id: "z1", kind: "zone", side: "neutral", x: 0.2, y: 0.3, radius: 0.1, label: "Zone" });
  const moved = moveMark(s, "s1", "z1", { x: 0.9, y: -2 });
  assert.deepEqual([findStep(moved, "s1")?.marks[0]?.x, findStep(moved, "s1")?.marks[0]?.y], [0.9, 0]);
  assert.deepEqual([findStep(s, "s1")?.marks[0]?.x, findStep(s, "s1")?.marks[0]?.y], [0.2, 0.3]);
  assert.equal(moveMark(s, "s1", "missing", { x: 0.5, y: 0.5 }), s);
});

test("replaceHero preserves marker identity, team, and map position", () => {
  let s = placeHero(base(), "s1", hero("a", "red", 0.31, 0.72));
  s = replaceHero(s, "s1", "m-a", "h-new", "new-hero");
  assert.deepEqual(findStep(s, "s1")?.heroes[0], { id: "m-a", heroId: "h-new", heroSlug: "new-hero", team: "red", x: 0.31, y: 0.72 });
});

test("replaceHero rejects a hero already used by another marker", () => {
  let s = placeHero(base(), "s1", hero("a"));
  s = placeHero(s, "s1", hero("b"));
  assert.equal(replaceHero(s, "s1", "m-a", "h-b", "hero-b"), s);
});

test("positions are clamped to the map", () => {
  const s = placeHero(base(), "s1", hero("a", "blue", -3, 7));
  assert.deepEqual([findStep(s, "s1")?.heroes[0]?.x, findStep(s, "s1")?.heroes[0]?.y], [0, 1]);
  const m = moveHero(s, "s1", "m-a", { x: 2, y: -1 });
  assert.deepEqual([findStep(m, "s1")?.heroes[0]?.x, findStep(m, "s1")?.heroes[0]?.y], [1, 0]);
});

test("hero rules: no hero twice in a Step, at most 5 per team, ids unique, unknown ids do nothing", () => {
  let s = base();
  s = placeHero(s, "s1", hero("a", "blue"));
  const step = findStep(s, "s1");
  assert.ok(step);
  assert.equal(canPlaceHero(step, "h-a", "red"), "duplicate_hero", "the same hero cannot be on both teams");
  assert.equal(placeHero(s, "s1", { ...hero("a", "red"), id: "m-other" }), s);
  assert.equal(placeHero(s, "s1", { ...hero("z", "blue"), id: "m-a" }), s, "marker id already used");
  for (let i = 0; i < MAX_HEROES_PER_TEAM - 1; i++) s = placeHero(s, "s1", hero(`b${i}`, "blue"));
  const full = findStep(s, "s1");
  assert.equal(full?.heroes.filter((h) => h.team === "blue").length, MAX_HEROES_PER_TEAM);
  assert.equal(canPlaceHero(full!, "h-new", "blue"), "team_full");
  assert.equal(placeHero(s, "s1", hero("new", "blue")), s);
  assert.equal(canPlaceHero(full!, "h-new", "red"), "ok");
  assert.equal(canPlaceHero(full!, "h-new", "green" as Team), "bad_team");
  assert.equal(placeHero(s, "nope", hero("q", "red")), s);
  assert.equal(moveHero(s, "s1", "nope", { x: 0.5, y: 0.5 }), s);
  assert.equal(removeHero(s, "s1", "nope"), s);
});

test("duplicateStep copies everything deeply and keeps marker ids; editing the copy leaves the original alone", () => {
  let s = two();
  s = addPath(s, "s1", { id: "p1", side: "blue", arrow: true, points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] });
  const copied = duplicateStep(s, "s1", "s1b");
  assert.deepEqual(copied.steps.map((st) => st.id), ["s1", "s1b", "s2"], "inserted right after the source");
  const original = findStep(copied, "s1")!;
  const copy = findStep(copied, "s1b")!;
  assert.deepEqual(copy.heroes, original.heroes);
  assert.deepEqual(copy.heroes.map((h) => h.id), ["m-a", "m-b"]);
  assert.notEqual(copy.heroes[0], original.heroes[0]);
  assert.notEqual(copy.paths[0]?.points, original.paths[0]?.points);
  const edited = moveHero(copied, "s1b", "m-a", { x: 0.99, y: 0.99 });
  assert.equal(findStep(edited, "s1")?.heroes[0]?.x, 0.2);
  assert.equal(findStep(edited, "s1b")?.heroes[0]?.x, 0.99);
  assert.equal(duplicateStep(s, "missing", "x"), s);
  assert.equal(duplicateStep(s, "s1", "s2"), s, "new id must be unused");
});

test("addStep, reorderStep, deleteStep and renameStep", () => {
  let s = base();
  s = addStep(s, "s2");
  s = addStep(s, "s3", "  Fight  ");
  assert.deepEqual(s.steps.map((st) => st.name), ["1", "2", "Fight"]);
  assert.equal(addStep(s, "s3"), s, "duplicate id refused");
  s = reorderStep(s, 2, 0);
  assert.deepEqual(s.steps.map((st) => st.id), ["s3", "s1", "s2"]);
  assert.equal(reorderStep(s, 0, 0), s);
  assert.equal(reorderStep(s, 0, 9), s);
  assert.equal(reorderStep(s, -1, 1), s);
  s = renameStep(s, "s1", "Rotate");
  assert.equal(findStep(s, "s1")?.name, "Rotate");
  assert.equal(renameStep(s, "s1", "   "), s, "empty name ignored");
  s = deleteStep(s, "s3");
  assert.deepEqual(s.steps.map((st) => st.id), ["s1", "s2"]);
  assert.equal(deleteStep(s, "nope"), s);
  s = deleteStep(deleteStep(s, "s1"), "s2");
  assert.equal(s.steps.length, 1, "the last Step cannot be deleted");
  assert.equal(renameScenario(s, "  "), s);
  assert.equal(renameScenario(s, "New name").name, "New name");
});

test("Step count is capped", () => {
  let s = base();
  for (let i = 2; i <= MAX_STEPS + 5; i++) s = addStep(s, `s${i}`);
  assert.equal(s.steps.length, MAX_STEPS);
  assert.equal(duplicateStep(s, "s1", "extra"), s);
});

test("paths need two points and are clamped; marks are cleaned; removal works", () => {
  let s = base();
  assert.equal(addPath(s, "s1", { id: "p", side: "red", arrow: false, points: [{ x: 0.1, y: 0.1 }] }), s);
  s = addPath(s, "s1", { id: "p", side: "red", arrow: true, points: [{ x: -1, y: 0.2 }, { x: 2, y: 0.4 }] });
  assert.deepEqual(findStep(s, "s1")?.paths[0]?.points, [{ x: 0, y: 0.2 }, { x: 1, y: 0.4 }]);
  assert.equal(addPath(s, "s1", { id: "p", side: "red", arrow: true, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }), s, "id already used");
  assert.equal(findStep(removePath(s, "s1", "p"), "s1")?.paths.length, 0);
  s = addMark(s, "s1", { id: "z", kind: "zone", side: "neutral", x: 0.5, y: 0.5, radius: 5, label: "  Baron   pit  " });
  const mark = findStep(s, "s1")?.marks[0];
  assert.equal(mark?.radius, 0.25, "radius capped");
  assert.equal(mark?.label, "Baron pit");
  const resized = resizeMark(s, "s1", "z", 0.18);
  assert.equal(findStep(resized, "s1")?.marks[0]?.radius, 0.18);
  assert.equal(findStep(s, "s1")?.marks[0]?.radius, 0.25, "resize is immutable");
  assert.equal(resizeMark(s, "s1", "z", 0.001).steps[0]?.marks[0]?.radius, 0.01, "radius minimum is enforced");
  assert.equal(resizeMark(s, "s1", "z", 1).steps[0]?.marks[0]?.radius, 0.25, "radius maximum is enforced");
  assert.equal(resizeMark(s, "s1", "missing", 0.1), s, "unknown mark is ignored");
  const withoutZone = removeMark(resized, "s1", "z");
  assert.equal(findStep(withoutZone, "s1")?.marks.length, 0, "a zone can be removed");
  assert.equal(findStep(resized, "s1")?.marks.length, 1, "removal is immutable");
  assert.equal(removeMark(s, "s1", "missing"), s, "unknown mark is ignored");

});

// ---- undo / redo ----

test("undo and redo walk through changes; a new change drops the redo branch; no-ops add nothing", () => {
  let h = createHistory(base());
  assert.equal(canUndo(h) || canRedo(h), false);
  h = commit(h, placeHero(h.present, "s1", hero("a")));
  h = commit(h, placeHero(h.present, "s1", hero("b", "red")));
  assert.equal(commit(h, h.present), h, "same object = nothing happened");
  assert.equal(commit(h, placeHero(h.present, "s1", hero("a"))), h, "refused placement is not an undo step");
  assert.equal(h.present.steps[0]?.heroes.length, 2);
  h = undo(h);
  assert.equal(h.present.steps[0]?.heroes.length, 1);
  h = undo(h);
  assert.equal(h.present.steps[0]?.heroes.length, 0);
  assert.equal(undo(h), h, "nothing left to undo");
  h = redo(h);
  h = redo(h);
  assert.equal(h.present.steps[0]?.heroes.length, 2);
  assert.equal(redo(h), h);
  h = undo(h);
  h = commit(h, placeHero(h.present, "s1", hero("c", "red")));
  assert.equal(canRedo(h), false, "a new change clears redo");
  assert.deepEqual(h.present.steps[0]?.heroes.map((x) => x.id), ["m-a", "m-c"]);
});

test("history keeps at most HISTORY_LIMIT undo steps", () => {
  let h = createHistory(base());
  for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = commit(h, renameScenario(h.present, `n${i}`));
  assert.equal(h.past.length, HISTORY_LIMIT);
  for (let i = 0; i < HISTORY_LIMIT; i++) h = undo(h);
  assert.equal(canUndo(h), false);
});

// ---- Play ----

test("interpolateHeroes: shared markers move in a line, new ones fade in, removed ones fade out", () => {
  const s = two();
  const a = findStep(moveHero(s, "s1", "m-a", { x: 0, y: 0 }), "s1")!;
  const bScenario = placeHero(moveHero(addStep(s, "s9"), "s1", "m-a", { x: 0, y: 0 }), "s1", hero("c", "blue", 0.4, 0.4));
  // build step B by hand: m-a moved to (1,1), m-b removed, m-c added
  const b = { ...findStep(bScenario, "s9")!, heroes: [{ ...hero("a", "blue", 1, 1) }, { ...hero("c", "blue", 0.6, 0.6) }] };
  const mid = interpolateHeroes(a, b, 0.5);
  const byId = new Map(mid.map((m) => [m.id, m]));
  assert.deepEqual([byId.get("m-a")?.x, byId.get("m-a")?.y, byId.get("m-a")?.opacity], [0.5, 0.5, 1]);
  assert.equal(byId.get("m-b")?.opacity, 0.5, "only in A: fading out");
  assert.equal(byId.get("m-c")?.opacity, 0.5, "only in B: fading in");
  assert.equal(interpolateHeroes(a, b, 0).find((m) => m.id === "m-a")?.x, 0);
  assert.equal(interpolateHeroes(a, b, 1).find((m) => m.id === "m-a")?.x, 1);
  assert.equal(interpolateHeroes(a, b, 9).find((m) => m.id === "m-a")?.x, 1, "t is clamped");
  assert.equal(easeInOut(0), 0);
  assert.equal(easeInOut(1), 1);
  assert.equal(easeInOut(0.5), 0.5);
});

test("playbackFrame: hold, move, next Step, finish", () => {
  const f = (ms: number, n = 3) => playbackFrame(n, ms, 1000, 500);
  assert.deepEqual(f(0), { from: 0, to: 1, t: 0, done: false });
  assert.deepEqual(f(500), { from: 0, to: 1, t: 0, done: false }, "still holding");
  assert.deepEqual(f(1000), { from: 0, to: 1, t: 0.5, done: false });
  assert.deepEqual(f(1500), { from: 1, to: 2, t: 0, done: false });
  assert.deepEqual(f(2999), { from: 1, to: 2, t: 0.9993333333333334 > 1 ? 1 : f(2999).t, done: false });
  assert.deepEqual(f(3000), { from: 2, to: 2, t: 0, done: false }, "holding on the last Step");
  assert.deepEqual(f(3500), { from: 2, to: 2, t: 0, done: true });
  assert.deepEqual(f(-50), { from: 0, to: 1, t: 0, done: false });
  assert.equal(playbackFrame(1, 0, 1000, 500).done, true, "one Step: nothing to play");
  assert.equal(playbackFrame(0, 0, 1000, 500).done, true);
});
