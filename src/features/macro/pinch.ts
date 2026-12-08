// Macro Planner two-finger gesture math. Pure, no DOM: tested with node:test (tests/macro/pinch.test.ts).
//
// A pinch is two touches: their distance gives the zoom factor (coords.ts zoomAt) and their midpoint is the zoom anchor.
// Moving the midpoint pans the map (coords.ts panBy), so one gesture can zoom and pan together.

import type { Point } from "./coords";

/** Two touches closer than this (px) are treated as one finger: the ratio of tiny distances is too noisy to zoom by. */
export const MIN_PINCH_DISTANCE = 12;

export function touchDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function touchCenter(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/** Zoom factor for one pinch step (new finger distance / previous). 1 when either distance is missing or too small. */
export function pinchFactor(previous: number, next: number): number {
  if (!Number.isFinite(previous) || !Number.isFinite(next)) return 1;
  if (previous < MIN_PINCH_DISTANCE || next < MIN_PINCH_DISTANCE) return 1;
  return next / previous;
}
