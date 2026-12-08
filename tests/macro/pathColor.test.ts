import { test } from "node:test";
import assert from "node:assert/strict";
import { exportScenarioJson, parseScenarioJson, sanitizeScenario } from "../../src/features/macro/scenarioJson.ts";
import { PATH_COLORS, addPath, createScenario, duplicateStep, isPathColor, type PathStroke } from "../../src/features/macro/scenario.ts";

// Run: node --experimental-strip-types --test tests/macro/pathColor.test.ts
// Color picker for drawn paths and arrows: a stroke may carry one palette key; no key = follow the team (how every older path looks).

const counter = () => {
  let n = 0;
  return () => `gen${++n}`;
};
const stroke = (id: string, over: Partial<PathStroke> = {}): PathStroke => ({ id, side: "blue", arrow: true, points: [{ x: 0.1, y: 0.1 }, { x: 0.6, y: 0.6 }], ...over });
const base = () => createScenario("sc", "Colors", "st", 1);

test("the palette is the five design-token colors and nothing else is a PathColor", () => {
  assert.deepEqual([...PATH_COLORS], ["rift", "loss", "accent", "win", "text"]);
  for (const c of PATH_COLORS) assert.ok(isPathColor(c), c);
  for (const bad of ["#ff0000", "red", "blue", "__proto__", "", null, undefined, 3, {}]) assert.ok(!isPathColor(bad), String(bad));
});

test("addPath keeps a palette color, drops any other value, and leaves a path without a color untouched", () => {
  let s = base();
  s = addPath(s, "st", stroke("a", { color: "win" }));
  s = addPath(s, "st", stroke("b", { color: "#ff0000" as never }));
  s = addPath(s, "st", stroke("c"));
  const [a, b, c] = s.steps[0]!.paths;
  assert.equal(a?.color, "win");
  assert.ok(b && !("color" in b), "an unknown color is not stored");
  assert.ok(c && !("color" in c), "no color means no key, so old data stays byte-identical");
  assert.equal(a?.side, "blue", "the team is still recorded");
});

test("duplicating a Step keeps each path's color", () => {
  let s = base();
  s = addPath(s, "st", stroke("a", { color: "accent" }));
  s = duplicateStep(s, "st", "st2");
  assert.equal(s.steps[1]?.paths[0]?.color, "accent");
});

test("export -> import keeps the color; a path with no color stays without one", () => {
  let s = base();
  s = addPath(s, "st", stroke("a", { color: "text" }));
  s = addPath(s, "st", stroke("b", { side: "red" }));
  const r = parseScenarioJson(exportScenarioJson(s), counter(), 0);
  assert.ok(r.ok);
  if (!r.ok) return;
  const [a, b] = r.scenario.steps[0]!.paths;
  assert.equal(a?.color, "text");
  assert.ok(b && !("color" in b));
});

test("import and device records drop unknown colors instead of storing them", () => {
  const raw = {
    id: "x",
    name: "n",
    steps: [{ id: "s", name: "s", heroes: [], marks: [], paths: [
      { id: "p1", side: "blue", arrow: true, color: "rgb(0,0,0)", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
      { id: "p2", side: "red", arrow: false, color: "loss", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
      { id: "p3", side: "red", arrow: false, color: 5, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
    ] }],
  };
  const s = sanitizeScenario(raw, counter(), 0, true);
  const [p1, p2, p3] = s!.steps[0]!.paths;
  assert.ok(p1 && !("color" in p1));
  assert.equal(p2?.color, "loss");
  assert.ok(p3 && !("color" in p3));
});
