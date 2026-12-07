// Macro Planner geometry (#536). Pure, no DOM: tested with node:test (tests/macro/coords.test.ts).
//
// Everything stored (markers, paths) is in MAP coordinates: x and y from 0 to 1 over the whole map image, independent of
// the image's pixel size and of the screen. The view (zoom + which map point is at the center of the viewport) turns map
// coordinates into screen pixels and back. Because the view is stored in map units, a resize or a rotation never moves a marker
// off the spot it was placed on.

/** Map background (R2, uploaded once; versioned by name). Static asset: long cache, same CORS policy as hero icons. */
export const MAP_URL = "https://assets.rovlab.app/maps/rov-5.0.webp";
/** Used until the image reports its real size (img.naturalWidth / naturalHeight). Only affects layout, never stored data. */
export const MAP_ASPECT_FALLBACK = 2211 / 1774; // Actual maps/rov-5.0.webp dimensions

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 6;

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
/** zoom 1 = the whole map fits the viewport. (cx, cy) = the map point shown at the center of the viewport. */
export interface View {
  zoom: number;
  cx: number;
  cy: number;
}

export const DEFAULT_VIEW: View = { zoom: 1, cx: 0.5, cy: 0.5 };

export const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);
const finite = (n: number, fallback: number) => (Number.isFinite(n) ? n : fallback);

export const clampUnit = (n: number) => clamp(finite(n, 0), 0, 1);
export const clampPoint = (p: Point): Point => ({ x: clampUnit(p.x), y: clampUnit(p.y) });

/** Size of the whole map in pixels at zoom 1: as large as fits ("contain") in the viewport. */
export function baseMapSize(viewport: Size, aspect: number): Size {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : MAP_ASPECT_FALLBACK;
  const width = Math.max(1, Math.min(viewport.width, viewport.height * a));
  return { width, height: width / a };
}

/** Size of the whole map in pixels at this view's zoom. */
export function mapSize(view: View, viewport: Size, aspect: number): Size {
  const base = baseMapSize(viewport, aspect);
  return { width: base.width * view.zoom, height: base.height * view.zoom };
}

/** Map point -> pixel inside the viewport. */
export function mapToScreen(p: Point, view: View, viewport: Size, aspect: number): Point {
  const size = mapSize(view, viewport, aspect);
  return {
    x: viewport.width / 2 + (p.x - view.cx) * size.width,
    y: viewport.height / 2 + (p.y - view.cy) * size.height,
  };
}

/** Pixel inside the viewport -> map point (not clamped: the pixel may be outside the map). */
export function screenToMap(s: Point, view: View, viewport: Size, aspect: number): Point {
  const size = mapSize(view, viewport, aspect);
  return {
    x: view.cx + (s.x - viewport.width / 2) / size.width,
    y: view.cy + (s.y - viewport.height / 2) / size.height,
  };
}

/** Keeps zoom in range and the center on the map, so the map can never be dragged out of reach. */
export function clampView(view: View): View {
  return {
    zoom: clamp(finite(view.zoom, 1), MIN_ZOOM, MAX_ZOOM),
    cx: clampUnit(finite(view.cx, 0.5)),
    cy: clampUnit(finite(view.cy, 0.5)),
  };
}

/** Zoom by `factor` while the map point under `anchor` (a viewport pixel: cursor, pinch center) stays under it. */
export function zoomAt(view: View, factor: number, anchor: Point, viewport: Size, aspect: number): View {
  const zoom = clamp(view.zoom * (Number.isFinite(factor) && factor > 0 ? factor : 1), MIN_ZOOM, MAX_ZOOM);
  if (zoom === view.zoom) return view;
  const under = screenToMap(anchor, view, viewport, aspect);
  const next = { ...view, zoom };
  const size = mapSize(next, viewport, aspect);
  return clampView({
    zoom,
    cx: under.x - (anchor.x - viewport.width / 2) / size.width,
    cy: under.y - (anchor.y - viewport.height / 2) / size.height,
  });
}

/** Move the view by a drag of (dx, dy) pixels: the map follows the finger. */
export function panBy(view: View, dx: number, dy: number, viewport: Size, aspect: number): View {
  const size = mapSize(view, viewport, aspect);
  return clampView({ ...view, cx: view.cx - dx / size.width, cy: view.cy - dy / size.height });
}

/** CSS-ready rectangle of the whole map inside the viewport (for an <image> / <svg> that covers the map). */
export function mapRect(view: View, viewport: Size, aspect: number): { x: number; y: number; width: number; height: number } {
  const size = mapSize(view, viewport, aspect);
  const origin = mapToScreen({ x: 0, y: 0 }, view, viewport, aspect);
  return { x: origin.x, y: origin.y, width: size.width, height: size.height };
}

/** Is this viewport pixel on the map image? Taps outside it must not place markers. */
export function isOnMap(s: Point, view: View, viewport: Size, aspect: number): boolean {
  const p = screenToMap(s, view, viewport, aspect);
  return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}
