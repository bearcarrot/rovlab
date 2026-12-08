import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_VIEW, MAX_ZOOM, MIN_ZOOM, panBy, screenToMap, zoomAt, type View } from "../../src/features/macro/coords.ts";
import { MIN_PINCH_DISTANCE, pinchFactor, touchCenter, touchDistance } from "../../src/features/macro/pinch.ts";

// Run: node --experimental-strip-types --test tests/macro/pinch.test.ts
// Pinch zoom on the Macro Planner map (1.6.4): fingers apart zoom in, together zoom out, the point between them stays put.

const ASPECT = 2211 / 1774;
const VP = { width: 1000, height: 1000 / ASPECT };
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

test("touchDistance and touchCenter", () => {
  near(touchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  assert.deepEqual(touchCenter({ x: 10, y: 20 }, { x: 30, y: 40 }), { x: 20, y: 30 });
});

test("pinchFactor is the ratio of finger distances: apart > 1, together < 1, still = 1", () => {
  near(pinchFactor(100, 150), 1.5);
  near(pinchFactor(150, 100), 2 / 3);
  assert.equal(pinchFactor(100, 100), 1);
});

test("pinchFactor ignores a missing, tiny or non-finite distance instead of jumping the zoom", () => {
  assert.equal(pinchFactor(0, 120), 1, "gesture just started");
  assert.equal(pinchFactor(MIN_PINCH_DISTANCE - 1, 200), 1);
  assert.equal(pinchFactor(200, MIN_PINCH_DISTANCE - 1), 1);
  assert.equal(pinchFactor(Number.NaN, 100), 1);
  assert.equal(pinchFactor(100, Number.POSITIVE_INFINITY), 1);
});

test("pinching apart zooms in and keeps the map point between the fingers under them", () => {
  const anchor = { x: 640, y: 210 };
  const before: View = { zoom: 1.5, cx: 0.4, cy: 0.6 };
  const after = zoomAt(before, pinchFactor(80, 200), anchor, VP, ASPECT);
  assert.ok(after.zoom > before.zoom);
  const a = screenToMap(anchor, before, VP, ASPECT);
  const b = screenToMap(anchor, after, VP, ASPECT);
  near(a.x, b.x);
  near(a.y, b.y);
});

test("pinching together zooms out, never below the whole map", () => {
  let view: View = { zoom: 2, cx: 0.3, cy: 0.3 };
  for (let i = 0; i < 30; i++) view = zoomAt(view, pinchFactor(200, 80), { x: 500, y: 200 }, VP, ASPECT);
  assert.equal(view.zoom, MIN_ZOOM);
});

test("repeated pinch steps stop at the maximum zoom", () => {
  let view: View = DEFAULT_VIEW;
  for (let i = 0; i < 40; i++) view = zoomAt(view, pinchFactor(100, 130), { x: 500, y: 200 }, VP, ASPECT);
  assert.equal(view.zoom, MAX_ZOOM);
});

test("a pinch step with a moving midpoint zooms at the old midpoint, then pans by the midpoint's move", () => {
  const before: View = { zoom: 2, cx: 0.5, cy: 0.5 };
  const oldCenter = { x: 400, y: 250 };
  const move = { dx: 30, dy: -12 };
  const zoomed = zoomAt(before, 1.4, oldCenter, VP, ASPECT);
  const after = panBy(zoomed, move.dx, move.dy, VP, ASPECT);
  // the map point that was under the old midpoint is now under the new midpoint
  const under = screenToMap(oldCenter, before, VP, ASPECT);
  const now = screenToMap({ x: oldCenter.x + move.dx, y: oldCenter.y + move.dy }, after, VP, ASPECT);
  near(under.x, now.x, 1e-6);
  near(under.y, now.y, 1e-6);
});
