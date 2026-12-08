// Freehand path helpers for the Macro Planner (#536). Pure: tested with node:test (tests/macro/path.test.ts).
// A finger or mouse sends many points per second; stored paths are thinned first so a scenario stays small and the
// SVG stays cheap to draw.

import { MAX_POINTS_PER_PATH } from "./scenario.ts";
import type { Point } from "./coords.ts";

/** Distance from p to the segment a-b (map units). */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ramer-Douglas-Peucker: drops points that are within `tolerance` of the straight line between the kept ones. Ends are kept. */
export function simplifyPath(points: readonly Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length <= 2 || !first || !last) return points.slice();
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  // iterative so a long stroke cannot overflow the call stack
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const range = stack.pop();
    if (!range) break;
    const [start, end] = range;
    const a = points[start];
    const b = points[end];
    if (!a || !b) continue;
    let worst = -1;
    let at = -1;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      if (!p) continue;
      const d = distanceToSegment(p, a, b);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at !== -1 && worst > tolerance) {
      keep[at] = true;
      stack.push([start, at], [at, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Even thinning down to `max` points (first and last are kept) for a stroke that is still too long after simplifying. */
export function capPoints(points: readonly Point[], max: number = MAX_POINTS_PER_PATH): Point[] {
  if (points.length <= max || max < 2) return points.length <= max ? points.slice() : points.slice(0, Math.max(0, max));
  const out: Point[] = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) {
    const p = points[Math.round(i * step)];
    if (p) out.push(p);
  }
  return out;
}

/** Finished stroke: simplify (about 0.4% of the map width), then cap. Fewer than 2 points means "not a path". */
export function finishStroke(points: readonly Point[], tolerance = 0.004): Point[] {
  return capPoints(simplifyPath(points, tolerance));
}

/** Total length of a path in map units (used to ignore taps that are not real strokes). */
export function pathLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

/** The two barbs of an arrowhead at the end of the path, `size` map units long, +-25 degrees from the direction of travel. */
export function arrowBarbs(points: readonly Point[], size = 0.02): [Point, Point] | null {
  const end = points[points.length - 1];
  if (!end) return null;
  // direction from the last point that is not on top of the end
  let from: Point | undefined;
  for (let i = points.length - 2; i >= 0; i--) {
    const p = points[i];
    if (p && Math.hypot(end.x - p.x, end.y - p.y) > 1e-6) {
      from = p;
      break;
    }
  }
  if (!from) return null;
  const angle = Math.atan2(end.y - from.y, end.x - from.x);
  const spread = (25 * Math.PI) / 180;
  const barb = (sign: number): Point => ({
    x: end.x - size * Math.cos(angle + sign * spread),
    y: end.y - size * Math.sin(angle + sign * spread),
  });
  return [barb(1), barb(-1)];
}
