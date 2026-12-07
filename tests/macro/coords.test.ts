import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_VIEW,
  MAX_ZOOM,
  MIN_ZOOM,
  baseMapSize,
  clampPoint,
  clampView,
  isOnMap,
  mapRect,
  mapToScreen,
  panBy,
  screenToMap,
  zoomAt,
  type Point,
  type Size,
  type View,
} from "../../src/features/macro/coords.ts";
import { arrowBarbs, capPoints, finishStroke, pathLength, simplifyPath } from "../../src/features/macro/path.ts";

// Run: node --experimental-strip-types --test tests/macro/coords.test.ts
// #536: marker and path positions must stay on the same spot of the map after resize, zoom and pan.

const ASPECT = 1.28;
const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);
const nearPoint = (a: Point, b: Point, eps = 1e-9) => {
  near(a.x, b.x, eps);
  near(a.y, b.y, eps);
};

const VIEWPORTS: Size[] = [
  { width: 390, height: 520 }, // iPhone portrait
  { width: 844, height: 390 }, // iPhone landscape
  { width: 1024, height: 700 }, // iPad
  { width: 1280, height: 800 }, // desktop
];
const VIEWS: View[] = [DEFAULT_VIEW, { zoom: 2, cx: 0.3, cy: 0.7 }, { zoom: 5.5, cx: 0.9, cy: 0.1 }];
const POINTS: Point[] = [
  { x: 0, y: 0 },
  { x: 0.25, y: 0.75 },
  { x: 0.5, y: 0.5 },
  { x: 1, y: 1 },
];

test("map -> screen -> map returns the same point for every viewport and view", () => {
  for (const vp of VIEWPORTS) {
    for (const view of VIEWS) {
      for (const p of POINTS) nearPoint(screenToMap(mapToScreen(p, view, vp, ASPECT), view, vp, ASPECT), p);
    }
  }
});

test("resize keeps a marker on the same spot of the map: its place inside the map rectangle does not change", () => {
  const p = { x: 0.3, y: 0.7 };
  for (const view of VIEWS) {
    for (const vp of VIEWPORTS) {
      const s = mapToScreen(p, view, vp, ASPECT);
      const rect = mapRect(view, vp, ASPECT);
      near((s.x - rect.x) / rect.width, p.x);
      near((s.y - rect.y) / rect.height, p.y);
    }
  }
});

test("zoom 1 fits the whole map (contain) and keeps its aspect ratio", () => {
  for (const vp of VIEWPORTS) {
    const size = baseMapSize(vp, ASPECT);
    assert.ok(size.width <= vp.width + 1e-9 && size.height <= vp.height + 1e-9);
    near(size.width / size.height, ASPECT);
    assert.ok(Math.abs(size.width - vp.width) < 1e-9 || Math.abs(size.height - vp.height) < 1e-9, "touches one edge");
  }
  const bad = baseMapSize({ width: 400, height: 400 }, 0);
  assert.ok(Number.isFinite(bad.width) && bad.width > 0, "a missing aspect falls back instead of breaking");
});

test("zoomAt keeps the map point under the pinch / cursor where it was", () => {
  const vp = { width: 1024, height: 700 };
  const anchor = { x: 700, y: 260 };
  for (const factor of [1.5, 2, 3.7]) {
    const before = DEFAULT_VIEW;
    const after = zoomAt(before, factor, anchor, vp, ASPECT);
    assert.ok(after.zoom > before.zoom);
    nearPoint(screenToMap(anchor, after, vp, ASPECT), screenToMap(anchor, before, vp, ASPECT));
  }
});

test("a marker stays on its spot of the map through zoom in, pan and zoom out", () => {
  const vp = { width: 844, height: 390 };
  const marker = { x: 0.62, y: 0.41 };
  let view = DEFAULT_VIEW;
  view = zoomAt(view, 3, { x: 500, y: 150 }, vp, ASPECT);
  view = panBy(view, -40, 25, vp, ASPECT);
  // the tap at the marker's current pixel resolves back to the marker's map position
  nearPoint(screenToMap(mapToScreen(marker, view, vp, ASPECT), view, vp, ASPECT), marker);
  view = zoomAt(view, 1 / 3, { x: 500, y: 150 }, vp, ASPECT);
  nearPoint(screenToMap(mapToScreen(marker, view, vp, ASPECT), view, vp, ASPECT), marker);
});

test("zoom is limited to the allowed range; at the limit the view is returned unchanged", () => {
  const vp = { width: 800, height: 600 };
  let view: View = DEFAULT_VIEW;
  for (let i = 0; i < 20; i++) view = zoomAt(view, 2, { x: 400, y: 300 }, vp, ASPECT);
  assert.equal(view.zoom, MAX_ZOOM);
  assert.equal(zoomAt(view, 2, { x: 10, y: 10 }, vp, ASPECT), view);
  for (let i = 0; i < 20; i++) view = zoomAt(view, 0.5, { x: 400, y: 300 }, vp, ASPECT);
  assert.equal(view.zoom, MIN_ZOOM);
  assert.equal(zoomAt(DEFAULT_VIEW, Number.NaN, { x: 1, y: 1 }, vp, ASPECT), DEFAULT_VIEW, "a bad factor changes nothing");
});

test("panBy moves the map by the drag distance and cannot lose the map", () => {
  const vp = { width: 1000, height: 800 };
  const view: View = { zoom: 3, cx: 0.5, cy: 0.5 };
  const p = { x: 0.5, y: 0.5 };
  const before = mapToScreen(p, view, vp, ASPECT);
  const after = mapToScreen(p, panBy(view, 30, -12, vp, ASPECT), vp, ASPECT);
  near(after.x - before.x, 30, 1e-6);
  near(after.y - before.y, -12, 1e-6);
  const far = panBy(view, -1e9, 1e9, vp, ASPECT);
  assert.ok(far.cx >= 0 && far.cx <= 1 && far.cy >= 0 && far.cy <= 1);
  assert.deepEqual(clampView({ zoom: 99, cx: -3, cy: Number.NaN }), { zoom: MAX_ZOOM, cx: 0, cy: 0.5 });
});

test("points are clamped to the map; taps outside the map image are detected", () => {
  assert.deepEqual(clampPoint({ x: -0.2, y: 1.4 }), { x: 0, y: 1 });
  assert.deepEqual(clampPoint({ x: Number.NaN, y: 0.3 }), { x: 0, y: 0.3 });
  const vp = { width: 400, height: 800 }; // tall viewport: bars above and below the wide map
  assert.equal(isOnMap({ x: 200, y: 400 }, DEFAULT_VIEW, vp, ASPECT), true);
  assert.equal(isOnMap({ x: 200, y: 5 }, DEFAULT_VIEW, vp, ASPECT), false);
});

// ---- paths ----

test("simplifyPath drops points on a straight line and keeps corners and both ends", () => {
  const line = Array.from({ length: 50 }, (_, i) => ({ x: i / 49, y: 0.5 }));
  assert.deepEqual(simplifyPath(line, 0.001), [line[0], line[49]]);
  const corner = [{ x: 0, y: 0 }, { x: 0.25, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.25 }, { x: 0.5, y: 0.5 }];
  assert.deepEqual(simplifyPath(corner, 0.001), [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }]);
  assert.deepEqual(simplifyPath([{ x: 0, y: 0 }], 0.01), [{ x: 0, y: 0 }]);
  assert.deepEqual(simplifyPath([], 0.01), []);
});

test("capPoints keeps first and last and never exceeds the limit; finishStroke never makes a stroke longer", () => {
  const wiggle = Array.from({ length: 1000 }, (_, i) => ({ x: i / 999, y: 0.5 + Math.sin(i / 7) * 0.1 }));
  const capped = capPoints(wiggle, 50);
  assert.equal(capped.length, 50);
  assert.deepEqual(capped[0], wiggle[0]);
  assert.deepEqual(capped[49], wiggle[999]);
  const done = finishStroke(wiggle);
  assert.ok(done.length <= 200 && done.length < wiggle.length);
  assert.deepEqual(done[0], wiggle[0]);
  assert.deepEqual(done[done.length - 1], wiggle[999]);
});

test("pathLength and arrowBarbs", () => {
  near(pathLength([{ x: 0, y: 0 }, { x: 0.3, y: 0.4 }]), 0.5);
  assert.equal(pathLength([{ x: 0.1, y: 0.1 }]), 0);
  const barbs = arrowBarbs([{ x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }], 0.02);
  assert.ok(barbs);
  const [a, b] = barbs;
  assert.ok(a.x < 0.6 && b.x < 0.6, "barbs trail behind the tip");
  near(a.y - 0.5, -(b.y - 0.5), 1e-9);
  assert.equal(arrowBarbs([{ x: 0.5, y: 0.5 }]), null);
  assert.equal(arrowBarbs([{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }]), null, "no direction, no arrowhead");
});
