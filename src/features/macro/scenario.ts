// Macro Planner scenario model (#536). Pure and immutable: every function returns a new Scenario (or the same object when
// nothing changed), so each Step keeps its own markers and no edit can leak into another Step. No DOM, no clock, no ids made
// here (the caller passes them), so it runs under node:test (tests/macro/scenario.test.ts).
// Stored only on the device (IndexedDB, see store.ts): nothing here talks to a server.

import { clampPoint, clampUnit, type Point } from "./coords.ts";

export type Team = "blue" | "red";
export type Side = Team | "neutral";
export const TEAMS: readonly Team[] = ["blue", "red"];

export const MAX_HEROES_PER_TEAM = 5;
export const MAX_STEPS = 30;
export const MAX_PATHS_PER_STEP = 60;
export const MAX_POINTS_PER_PATH = 200;
export const MAX_MARKS_PER_STEP = 40;
export const NAME_MAX = 60;
export const LABEL_MAX = 40;
export const ZONE_RADIUS_MIN = 0.01;
export const ZONE_RADIUS_MAX = 0.25;

/**
 * Colors a drawn path can have. These are palette keys, not CSS: the page maps each key to a design token and the PNG
 * template to its hex, and an imported file can never put an arbitrary string into a stroke. A path without a color
 * follows its team (`side`), which is how every path drawn before this existed still looks.
 */
export const PATH_COLORS = ["rift", "loss", "accent", "win", "text"] as const;
export type PathColor = (typeof PATH_COLORS)[number];
export const isPathColor = (v: unknown): v is PathColor => typeof v === "string" && (PATH_COLORS as readonly string[]).includes(v);

/** A hero on the map. `id` is the marker's identity across Steps (it is what Play animates), not the hero's id. */
export interface HeroMarker {
  id: string;
  heroId: string;
  heroSlug: string;
  team: Team;
  x: number;
  y: number;
}
/** A drawn movement path. `arrow` puts an arrowhead at the last point. `color` overrides the team color when set. */
export interface PathStroke {
  id: string;
  side: Side;
  arrow: boolean;
  color?: PathColor;
  points: Point[];
}
/** A pin (objective, rotation point, note) or a circular zone. No vision / ward range is modelled: that is not accurate yet. */
export interface MapMark {
  id: string;
  kind: "pin" | "zone";
  side: Side;
  x: number;
  y: number;
  radius: number;
  label: string;
}
export interface Step {
  id: string;
  name: string;
  heroes: HeroMarker[];
  paths: PathStroke[];
  marks: MapMark[];
}
export interface Scenario {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  steps: Step[];
}

// ---------- helpers ----------

/** Trim, collapse whitespace, cut at `max` characters (by code point, so Thai marks and emoji are not split in half). */
export function cleanText(raw: unknown, max: number): string {
  const s = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  const parts = Array.from(s);
  return parts.length > max ? parts.slice(0, max).join("").trimEnd() : s;
}

const isTeam = (v: unknown): v is Team => v === "blue" || v === "red";

function emptyStep(id: string, name: string): Step {
  return { id, name: cleanText(name, NAME_MAX), heroes: [], paths: [], marks: [] };
}

function updateStep(s: Scenario, stepId: string, change: (step: Step) => Step): Scenario {
  const current = findStep(s, stepId);
  if (!current) return s;
  const next = change(current);
  if (next === current) return s;
  return { ...s, steps: s.steps.map((st) => (st.id === stepId ? next : st)) };
}

export const findStep = (s: Scenario, stepId: string): Step | undefined => s.steps.find((st) => st.id === stepId);

/** Stamp a save time. Kept out of the edit functions so they stay deterministic. */
export const touch = (s: Scenario, now: number): Scenario => ({ ...s, updatedAt: now });

// ---------- scenario and steps ----------

export function createScenario(id: string, name: string, firstStepId: string, now: number): Scenario {
  return { id, name: cleanText(name, NAME_MAX), createdAt: now, updatedAt: now, steps: [emptyStep(firstStepId, "1")] };
}

export function renameScenario(s: Scenario, name: string): Scenario {
  const next = cleanText(name, NAME_MAX);
  return next === "" || next === s.name ? s : { ...s, name: next };
}

/** Append an empty Step. */
export function addStep(s: Scenario, stepId: string, name?: string): Scenario {
  if (s.steps.length >= MAX_STEPS || s.steps.some((st) => st.id === stepId)) return s;
  return { ...s, steps: [...s.steps, emptyStep(stepId, name ?? String(s.steps.length + 1))] };
}

/** Copy a Step (markers, paths, marks) right after it. Marker ids are kept, so Play can follow a hero from one Step to the copy. */
export function duplicateStep(s: Scenario, stepId: string, newStepId: string): Scenario {
  const at = s.steps.findIndex((st) => st.id === stepId);
  const src = s.steps[at];
  if (!src || s.steps.length >= MAX_STEPS || s.steps.some((st) => st.id === newStepId)) return s;
  const copy: Step = {
    id: newStepId,
    name: src.name,
    heroes: src.heroes.map((h) => ({ ...h })),
    paths: src.paths.map((p) => ({ ...p, points: p.points.map((pt) => ({ ...pt })) })),
    marks: src.marks.map((m) => ({ ...m })),
  };
  return { ...s, steps: [...s.steps.slice(0, at + 1), copy, ...s.steps.slice(at + 1)] };
}

export function reorderStep(s: Scenario, from: number, to: number): Scenario {
  const n = s.steps.length;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= n || to >= n || from === to) return s;
  const steps = s.steps.slice();
  const [moved] = steps.splice(from, 1);
  if (!moved) return s;
  steps.splice(to, 0, moved);
  return { ...s, steps };
}

/** The last remaining Step cannot be deleted: a scenario always has at least one. */
export function deleteStep(s: Scenario, stepId: string): Scenario {
  if (s.steps.length <= 1 || !s.steps.some((st) => st.id === stepId)) return s;
  return { ...s, steps: s.steps.filter((st) => st.id !== stepId) };
}

export function renameStep(s: Scenario, stepId: string, name: string): Scenario {
  const next = cleanText(name, NAME_MAX);
  if (next === "") return s;
  return updateStep(s, stepId, (st) => (st.name === next ? st : { ...st, name: next }));
}

// ---------- heroes ----------

export type PlaceCheck = "ok" | "duplicate_hero" | "team_full" | "bad_team";

/** Why a hero cannot be placed: the same hero twice in one Step, or a 6th hero on one team. */
export function canPlaceHero(step: Step, heroId: string, team: Team): PlaceCheck {
  if (!isTeam(team)) return "bad_team";
  if (step.heroes.some((h) => h.heroId === heroId)) return "duplicate_hero";
  if (step.heroes.filter((h) => h.team === team).length >= MAX_HEROES_PER_TEAM) return "team_full";
  return "ok";
}

export function placeHero(s: Scenario, stepId: string, marker: HeroMarker): Scenario {
  const step = findStep(s, stepId);
  if (!step || step.heroes.some((h) => h.id === marker.id) || canPlaceHero(step, marker.heroId, marker.team) !== "ok") return s;
  const placed: HeroMarker = { ...marker, ...clampPoint(marker) };
  return updateStep(s, stepId, (st) => ({ ...st, heroes: [...st.heroes, placed] }));
}

export function moveHero(s: Scenario, stepId: string, markerId: string, to: Point): Scenario {
  const p = clampPoint(to);
  return updateStep(s, stepId, (st) =>
    st.heroes.some((h) => h.id === markerId)
      ? { ...st, heroes: st.heroes.map((h) => (h.id === markerId ? { ...h, x: p.x, y: p.y } : h)) }
      : st,
  );
}

/** Change a marker's hero while preserving its team, position, and identity. */
export function replaceHero(s: Scenario, stepId: string, markerId: string, heroId: string, heroSlug: string): Scenario {
  return updateStep(s, stepId, (st) => {
    const marker = st.heroes.find((h) => h.id === markerId);
    if (!marker || st.heroes.some((h) => h.id !== markerId && h.heroId === heroId)) return st;
    return { ...st, heroes: st.heroes.map((h) => h.id === markerId ? { ...h, heroId, heroSlug } : h) };
  });
}

export function removeHero(s: Scenario, stepId: string, markerId: string): Scenario {
  return updateStep(s, stepId, (st) =>
    st.heroes.some((h) => h.id === markerId) ? { ...st, heroes: st.heroes.filter((h) => h.id !== markerId) } : st,
  );
}

// ---------- paths and marks ----------

export function addPath(s: Scenario, stepId: string, path: PathStroke): Scenario {
  const points = path.points.slice(0, MAX_POINTS_PER_PATH).map(clampPoint);
  if (points.length < 2) return s;
  const step = findStep(s, stepId);
  if (!step || step.paths.length >= MAX_PATHS_PER_STEP || step.paths.some((p) => p.id === path.id)) return s;
  // A color outside the palette is dropped (the path then follows its team) instead of being stored.
  const { color, ...rest } = path;
  const stroke: PathStroke = { ...rest, ...(isPathColor(color) ? { color } : {}), points };
  return updateStep(s, stepId, (st) => ({ ...st, paths: [...st.paths, stroke] }));
}

export function removePath(s: Scenario, stepId: string, pathId: string): Scenario {
  return updateStep(s, stepId, (st) =>
    st.paths.some((p) => p.id === pathId) ? { ...st, paths: st.paths.filter((p) => p.id !== pathId) } : st,
  );
}

export function addMark(s: Scenario, stepId: string, mark: MapMark): Scenario {
  const step = findStep(s, stepId);
  if (!step || step.marks.length >= MAX_MARKS_PER_STEP || step.marks.some((m) => m.id === mark.id)) return s;
  const placed: MapMark = {
    ...mark,
    ...clampPoint(mark),
    radius: Math.min(ZONE_RADIUS_MAX, Math.max(ZONE_RADIUS_MIN, Number.isFinite(mark.radius) ? mark.radius : ZONE_RADIUS_MIN)),
    label: cleanText(mark.label, LABEL_MAX),
  };
  return updateStep(s, stepId, (st) => ({ ...st, marks: [...st.marks, placed] }));
}

export function moveMark(s: Scenario, stepId: string, markId: string, to: Point): Scenario {
  const p = clampPoint(to);
  return updateStep(s, stepId, (st) =>
    st.marks.some((m) => m.id === markId) ? { ...st, marks: st.marks.map((m) => (m.id === markId ? { ...m, x: p.x, y: p.y } : m)) } : st,
  );
}

/** Resize a zone while preserving its center; pins keep their fixed marker radius. */
export function resizeMark(s: Scenario, stepId: string, markId: string, radius: number): Scenario {
  const nextRadius = Math.min(ZONE_RADIUS_MAX, Math.max(ZONE_RADIUS_MIN, Number.isFinite(radius) ? radius : ZONE_RADIUS_MIN));
  return updateStep(s, stepId, (st) =>
    st.marks.some((m) => m.id === markId && m.kind === "zone")
      ? { ...st, marks: st.marks.map((m) => (m.id === markId && m.kind === "zone" ? { ...m, radius: nextRadius } : m)) }
      : st,
  );
}

export function removeMark(s: Scenario, stepId: string, markId: string): Scenario {
  return updateStep(s, stepId, (st) =>
    st.marks.some((m) => m.id === markId) ? { ...st, marks: st.marks.filter((m) => m.id !== markId) } : st,
  );
}

// ---------- undo / redo ----------

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}
export const HISTORY_LIMIT = 100;

export const createHistory = <T,>(present: T): History<T> => ({ past: [], present, future: [] });

/** One undo step per call. A change that returned the same object (nothing happened) adds nothing. Commit a drag once, on release. */
export function commit<T>(h: History<T>, next: T): History<T> {
  if (Object.is(next, h.present)) return h;
  const past = [...h.past, h.present];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, present: next, future: [] };
}

export function undo<T>(h: History<T>): History<T> {
  const previous = h.past[h.past.length - 1];
  if (previous === undefined) return h;
  return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  const [next, ...rest] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: rest };
}

export const canUndo = <T,>(h: History<T>) => h.past.length > 0;
export const canRedo = <T,>(h: History<T>) => h.future.length > 0;

// ---------- Play ----------

export interface PlayedHero extends HeroMarker {
  opacity: number;
}

export const easeInOut = (t: number) => {
  const x = clampUnit(t);
  return x * x * (3 - 2 * x);
};

/**
 * Hero positions between two Steps at progress t (0..1). The same marker id moves in a straight line; a hero that
 * is only in the first Step fades out, one only in the second fades in. Paths and marks are not interpolated.
 */
export function interpolateHeroes(a: Step, b: Step, t: number): PlayedHero[] {
  const k = clampUnit(t);
  const inB = new Map(b.heroes.map((h) => [h.id, h]));
  const inA = new Set(a.heroes.map((h) => h.id));
  const out: PlayedHero[] = [];
  for (const from of a.heroes) {
    const to = inB.get(from.id);
    out.push(to ? { ...from, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, opacity: 1 } : { ...from, opacity: 1 - k });
  }
  for (const to of b.heroes) if (!inA.has(to.id)) out.push({ ...to, opacity: k });
  return out;
}

export interface PlaybackFrame {
  from: number;
  to: number;
  t: number; // 0..1 inside the transition (0 while holding)
  done: boolean;
}

/**
 * Where Play is after `elapsedMs`: hold on Step i for `holdMs`, move to Step i+1 for `moveMs`, and so on. After the last
 * Step has been held, `done` is true. Single-Step scenarios are done at once.
 */
export function playbackFrame(stepCount: number, elapsedMs: number, moveMs: number, holdMs: number): PlaybackFrame {
  const last = Math.max(0, stepCount - 1);
  if (last === 0) return { from: 0, to: 0, t: 0, done: true };
  const hold = Math.max(0, holdMs);
  const move = Math.max(1, moveMs);
  const segment = hold + move;
  const elapsed = Math.max(0, elapsedMs);
  const i = Math.floor(elapsed / segment);
  if (i >= last) return elapsed >= last * segment + hold ? { from: last, to: last, t: 0, done: true } : { from: last, to: last, t: 0, done: false };
  const within = elapsed - i * segment;
  return { from: i, to: i + 1, t: within <= hold ? 0 : clampUnit((within - hold) / move), done: false };
}
