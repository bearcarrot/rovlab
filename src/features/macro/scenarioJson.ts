// Macro Planner scenario file (#536): export, import and the validation that every stored or imported scenario goes through.
// Pure (no DOM, no ids or clock of its own): tested with node:test (tests/macro/scenarioJson.test.ts).
//
// Import is untrusted input (a file someone sent): everything is re-built field by field. Unknown fields are dropped, numbers
// are clamped, limits are enforced by dropping the excess, ids are made unique, and the result always gets a NEW scenario id so
// an import can never overwrite a scenario that is already saved.

import { clampUnit } from "./coords.ts";
import {
  LABEL_MAX,
  MAX_HEROES_PER_TEAM,
  MAX_MARKS_PER_STEP,
  MAX_PATHS_PER_STEP,
  MAX_POINTS_PER_PATH,
  MAX_STEPS,
  NAME_MAX,
  ZONE_RADIUS_MAX,
  ZONE_RADIUS_MIN,
  cleanText,
  isPathColor,
  type HeroMarker,
  type MapMark,
  type PathStroke,
  type Scenario,
  type Side,
  type Step,
  type Team,
} from "./scenario.ts";

export const FILE_FORMAT = "rovlab-macro-scenario";
/** Bump when the shape changes and add a step to migrate older files. A file with a higher number is refused, not guessed at. */
export const SCHEMA_VERSION = 1;
export const MAX_JSON_BYTES = 1_000_000;

export type ImportError = "too_large" | "not_json" | "wrong_format" | "newer_version" | "invalid";
export type ImportResult = { ok: true; scenario: Scenario } | { ok: false; error: ImportError };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Keeps a valid, unused id; otherwise asks for a fresh one. */
function uniqueId(raw: unknown, used: Set<string>, newId: () => string): string {
  let id = typeof raw === "string" && ID_RE.test(raw) && !used.has(raw) ? raw : newId();
  while (used.has(id)) id = newId();
  used.add(id);
  return id;
}

function readSide(v: unknown): Side {
  return v === "blue" || v === "red" ? v : "neutral";
}

function readHeroes(raw: unknown, newId: () => string): HeroMarker[] {
  const out: HeroMarker[] = [];
  const ids = new Set<string>();
  const heroes = new Set<string>();
  const perTeam: Record<Team, number> = { blue: 0, red: 0 };
  for (const item of arr(raw)) {
    if (!isRec(item)) continue;
    const x = num(item.x);
    const y = num(item.y);
    const team = item.team === "blue" || item.team === "red" ? item.team : null;
    const heroId = typeof item.heroId === "string" && ID_RE.test(item.heroId) ? item.heroId : null;
    const heroSlug = typeof item.heroSlug === "string" && SLUG_RE.test(item.heroSlug) ? item.heroSlug : null;
    if (x === null || y === null || !team || !heroId || !heroSlug) continue;
    if (heroes.has(heroId) || perTeam[team] >= MAX_HEROES_PER_TEAM) continue;
    heroes.add(heroId);
    perTeam[team] += 1;
    out.push({ id: uniqueId(item.id, ids, newId), heroId, heroSlug, team, x: clampUnit(x), y: clampUnit(y) });
  }
  return out;
}

function readPaths(raw: unknown, newId: () => string): PathStroke[] {
  const out: PathStroke[] = [];
  const ids = new Set<string>();
  for (const item of arr(raw)) {
    if (out.length >= MAX_PATHS_PER_STEP) break;
    if (!isRec(item)) continue;
    const points = arr(item.points)
      .slice(0, MAX_POINTS_PER_PATH)
      .flatMap((p) => {
        if (!isRec(p)) return [];
        const x = num(p.x);
        const y = num(p.y);
        return x === null || y === null ? [] : [{ x: clampUnit(x), y: clampUnit(y) }];
      });
    if (points.length < 2) continue;
    // `color` is optional: files made before the color picker have none, and an unknown value is dropped (the path follows its team).
    out.push({ id: uniqueId(item.id, ids, newId), side: readSide(item.side), arrow: item.arrow === true, ...(isPathColor(item.color) ? { color: item.color } : {}), points });
  }
  return out;
}

function readMarks(raw: unknown, newId: () => string): MapMark[] {
  const out: MapMark[] = [];
  const ids = new Set<string>();
  for (const item of arr(raw)) {
    if (out.length >= MAX_MARKS_PER_STEP) break;
    if (!isRec(item)) continue;
    const x = num(item.x);
    const y = num(item.y);
    const kind = item.kind === "pin" || item.kind === "zone" ? item.kind : null;
    if (x === null || y === null || !kind) continue;
    const radius = Math.min(ZONE_RADIUS_MAX, Math.max(ZONE_RADIUS_MIN, num(item.radius) ?? ZONE_RADIUS_MIN));
    out.push({ id: uniqueId(item.id, ids, newId), kind, side: readSide(item.side), x: clampUnit(x), y: clampUnit(y), radius, label: cleanText(item.label, LABEL_MAX) });
  }
  return out;
}

/**
 * Rebuild a scenario from anything (an import, or a record read from IndexedDB). Returns null when there is no usable Step.
 * `keepId` keeps the scenario id (loading from the device); imports pass false and get a new one.
 */
export function sanitizeScenario(raw: unknown, newId: () => string, now: number, keepId: boolean): Scenario | null {
  if (!isRec(raw)) return null;
  const stepIds = new Set<string>();
  const steps: Step[] = [];
  for (const item of arr(raw.steps)) {
    if (steps.length >= MAX_STEPS) break;
    if (!isRec(item)) continue;
    steps.push({
      id: uniqueId(item.id, stepIds, newId),
      name: cleanText(item.name, NAME_MAX) || String(steps.length + 1),
      heroes: readHeroes(item.heroes, newId),
      paths: readPaths(item.paths, newId),
      marks: readMarks(item.marks, newId),
    });
  }
  if (steps.length === 0) return null;
  const id = keepId && typeof raw.id === "string" && ID_RE.test(raw.id) ? raw.id : newId();
  const createdAt = num(raw.createdAt) ?? now;
  return {
    id,
    name: cleanText(raw.name, NAME_MAX) || "Macro",
    createdAt,
    updatedAt: num(raw.updatedAt) ?? createdAt,
    steps,
  };
}

/** The file text for one scenario. `version` lets a future release read this file after the shape changes. */
export function exportScenarioJson(s: Scenario): string {
  return JSON.stringify({ format: FILE_FORMAT, version: SCHEMA_VERSION, scenario: s }, null, 2);
}

/** Byte size of a string as UTF-8, to check the file cap without trusting `.length` (Thai is 3 bytes per character). */
const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

export function parseScenarioJson(text: string, newId: () => string, now: number): ImportResult {
  if (utf8Bytes(text) > MAX_JSON_BYTES) return { ok: false, error: "too_large" };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "not_json" };
  }
  if (!isRec(data) || data.format !== FILE_FORMAT) return { ok: false, error: "wrong_format" };
  const version = num(data.version);
  if (version === null || !Number.isInteger(version) || version < 1) return { ok: false, error: "invalid" };
  if (version > SCHEMA_VERSION) return { ok: false, error: "newer_version" };
  const scenario = sanitizeScenario(data.scenario, newId, now, false);
  return scenario ? { ok: true, scenario } : { ok: false, error: "invalid" };
}
