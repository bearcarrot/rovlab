import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FAB_MARGIN, FAB_SIZE, clampFabPosition, parseFabPosition } from "../../src/features/coach/fabPosition.ts";

// Run: node --experimental-strip-types --test tests/coach/fabPosition.test.ts
// The Coach AI button remembers where it was dragged, in pixels. A position saved on a wider screen (iPad at 50% page
// zoom, landscape -> portrait, a narrower window) used to leave it off-screen for good.

const vp = { width: 1376, height: 1032 };

test("a position saved on a 2x wider screen comes back inside this one", () => {
  assert.deepEqual(clampFabPosition({ x: 2600, y: 1900 }, vp), { x: 1376 - FAB_SIZE - FAB_MARGIN, y: 1032 - FAB_SIZE - FAB_MARGIN });
});

test("positions inside the screen are kept; negative ones snap to the margin", () => {
  assert.deepEqual(clampFabPosition({ x: 400, y: 300 }, vp), { x: 400, y: 300 });
  assert.deepEqual(clampFabPosition({ x: -50, y: -10 }, vp), { x: FAB_MARGIN, y: FAB_MARGIN });
});

test("a screen smaller than the button still gives a visible spot", () => {
  assert.deepEqual(clampFabPosition({ x: 500, y: 500 }, { width: 60, height: 60 }), { x: FAB_MARGIN, y: FAB_MARGIN });
});

test("saved value parsing: junk is ignored", () => {
  assert.deepEqual(parseFabPosition('{"x":10,"y":20}'), { x: 10, y: 20 });
  assert.equal(parseFabPosition(null), null);
  assert.equal(parseFabPosition("not json"), null);
  assert.equal(parseFabPosition('{"x":"a","y":1}'), null);
  assert.equal(parseFabPosition('{"x":null,"y":1}'), null);
});

test("the button clamps the saved position on load, while dragging and when the screen size changes", () => {
  const s = readFileSync(new URL("../../src/features/coach/CoachFabLoader.tsx", import.meta.url), "utf8");
  assert.match(s, /import \{ clampFabPosition, parseFabPosition, type FabPosition \} from "\.\/fabPosition";/);
  assert.match(s, /const shown = position \? clampFabPosition\(position, viewport\) : null;/);
  assert.match(s, /style=\{shown \? \{ left: shown\.x, top: shown\.y \} : undefined\}/);
  assert.match(s, /window\.addEventListener\("resize", onResize\);/);
  assert.match(s, /clampFabPosition\(\{ x: drag\.startLeft \+ deltaX, y: drag\.startTop \+ deltaY \}, \{ width: window\.innerWidth, height: window\.innerHeight \}\)/);
  assert.doesNotMatch(s, /Math\.max\(8, Math\.min\(window\.innerWidth/, "one clamp, not two copies");
});
