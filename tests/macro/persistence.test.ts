import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FILE_FORMAT,
  MAX_JSON_BYTES,
  SCHEMA_VERSION,
  exportScenarioJson,
  parseScenarioJson,
  sanitizeScenario,
} from "../../src/features/macro/scenarioJson.ts";
import { addMark, addPath, addStep, createScenario, placeHero, type HeroMarker, type Scenario } from "../../src/features/macro/scenario.ts";
import { MAX_SCENARIOS, createMemoryStore, readRecord } from "../../src/features/macro/store.ts";

// Run: node --experimental-strip-types --test tests/macro/persistence.test.ts
// #536 Export / Import (versioned JSON) and local persistence. IndexedDB itself needs a browser: here the memory store (same
// interface) and the record validation that guards every read are covered; opening a saved scenario after a refresh is a manual check.

const counter = () => {
  let n = 0;
  return () => `gen${++n}`;
};
const hero = (id: string, team: "blue" | "red", x: number, y: number): HeroMarker => ({ id: `m-${id}`, heroId: `h-${id}`, heroSlug: `hero-${id}`, team, x, y });

function sample(): Scenario {
  let s = createScenario("sc-1", "Dragon fight", "st-1", 1000);
  s = placeHero(s, "st-1", hero("a", "blue", 0.2, 0.8));
  s = placeHero(s, "st-1", hero("b", "red", 0.8, 0.2));
  s = addPath(s, "st-1", { id: "p-1", side: "blue", arrow: true, points: [{ x: 0.2, y: 0.8 }, { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.4 }] });
  s = addMark(s, "st-1", { id: "k-1", kind: "zone", side: "neutral", x: 0.5, y: 0.5, radius: 0.08, label: "Dragon" });
  s = addStep(s, "st-2", "Rotate");
  return { ...s, updatedAt: 2000 };
}

const file = (scenario: unknown, over: Record<string, unknown> = {}) => JSON.stringify({ format: FILE_FORMAT, version: SCHEMA_VERSION, scenario, ...over });

// ---- export / import ----

test("export has the format and a version field; import gives the same content under a NEW scenario id", () => {
  const text = exportScenarioJson(sample());
  const parsed = JSON.parse(text);
  assert.equal(parsed.format, FILE_FORMAT);
  assert.equal(parsed.version, SCHEMA_VERSION);
  const r = parseScenarioJson(text, counter(), 5000);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.notEqual(r.scenario.id, "sc-1", "an import can never overwrite an existing scenario");
  const { id: _a, ...imported } = r.scenario;
  const { id: _b, ...original } = sample();
  assert.deepEqual(imported, original);
});

test("export -> import -> export is stable", () => {
  const first = parseScenarioJson(exportScenarioJson(sample()), counter(), 1);
  assert.ok(first.ok);
  if (!first.ok) return;
  const second = parseScenarioJson(exportScenarioJson(first.scenario), counter(), 1);
  assert.ok(second.ok);
  if (!second.ok) return;
  assert.deepEqual({ ...second.scenario, id: "" }, { ...first.scenario, id: "" });
});

test("refused files: not JSON, wrong format, newer version, bad version, too large, no Steps", () => {
  const ids = counter();
  assert.deepEqual(parseScenarioJson("{nope", ids, 0), { ok: false, error: "not_json" });
  assert.deepEqual(parseScenarioJson("[]", ids, 0), { ok: false, error: "wrong_format" });
  assert.deepEqual(parseScenarioJson(JSON.stringify({ format: "other", version: 1, scenario: sample() }), ids, 0), { ok: false, error: "wrong_format" });
  assert.deepEqual(parseScenarioJson(file(sample(), { version: SCHEMA_VERSION + 1 }), ids, 0), { ok: false, error: "newer_version" });
  for (const version of [0, -1, 1.5, "1", null]) {
    assert.deepEqual(parseScenarioJson(file(sample(), { version }), ids, 0), { ok: false, error: "invalid" }, String(version));
  }
  assert.deepEqual(parseScenarioJson(file({ id: "x", name: "n", steps: [] }), ids, 0), { ok: false, error: "invalid" });
  assert.deepEqual(parseScenarioJson(file("text"), ids, 0), { ok: false, error: "invalid" });
  assert.deepEqual(parseScenarioJson(" ".repeat(MAX_JSON_BYTES + 1), ids, 0), { ok: false, error: "too_large" });
  // Thai is 3 bytes per character: the cap is on bytes, not on string length
  assert.deepEqual(parseScenarioJson("ก".repeat(Math.ceil(MAX_JSON_BYTES / 3) + 1), ids, 0), { ok: false, error: "too_large" });
});

test("import re-builds everything: clamps, drops bad items, enforces limits, makes ids unique, ignores unknown fields", () => {
  const heroes = [
    { id: "m1", heroId: "h1", heroSlug: "arduin", team: "blue", x: -5, y: 9, evil: "<script>" },
    { id: "m1", heroId: "h2", heroSlug: "airi", team: "red", x: 0.5, y: 0.5 }, // duplicate marker id: gets a new one
    { id: "m3", heroId: "h1", heroSlug: "arduin", team: "red", x: 0.1, y: 0.1 }, // same hero twice: dropped
    { id: "m4", heroId: "h4", heroSlug: "../etc", team: "red", x: 0.1, y: 0.1 }, // bad slug: dropped
    { id: "m5", heroId: "h5", heroSlug: "x", team: "green", x: 0.1, y: 0.1 }, // bad team: dropped
    { id: "m6", heroId: "h6", heroSlug: "x", team: "red", x: "0.1", y: 0.1 }, // not a number: dropped
    ...Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, heroId: `hb${i}`, heroSlug: `hb${i}`, team: "blue", x: 0.3, y: 0.3 })),
  ];
  const raw = {
    id: "../../evil",
    name: "  ".concat("N".repeat(200)),
    createdAt: "later",
    steps: [
      {
        id: "s1",
        name: "",
        heroes,
        paths: [
          { id: "p1", side: "purple", arrow: "yes", points: [{ x: 0, y: 0 }, { x: 3, y: -3 }, { x: "a", y: 1 }] },
          { id: "p2", points: [{ x: 0, y: 0 }] },
          "junk",
        ],
        marks: [
          { id: "k1", kind: "zone", side: "red", x: 0.5, y: 0.5, radius: 99, label: "L".repeat(100) },
          { id: "k2", kind: "tower", x: 0.5, y: 0.5 },
        ],
        __proto__: { polluted: true },
      },
      { id: "s1", name: "Second", heroes: [], paths: [], marks: [] }, // duplicate step id: gets a new one
      null,
    ],
  };
  const r = parseScenarioJson(file(raw), counter(), 777);
  assert.ok(r.ok);
  if (!r.ok) return;
  const s = r.scenario;
  assert.match(s.id, /^gen\d+$/, "the hostile id is not kept");
  assert.equal(s.name.length, 60);
  assert.equal(s.createdAt, 777);
  assert.equal(s.steps.length, 2);
  assert.notEqual(s.steps[0]?.id, s.steps[1]?.id);
  assert.equal(s.steps[0]?.name, "1", "empty name falls back to the position");
  const hs = s.steps[0]?.heroes ?? [];
  assert.deepEqual(hs[0], { id: "m1", heroId: "h1", heroSlug: "arduin", team: "blue", x: 0, y: 1 });
  assert.equal(hs.filter((h) => h.team === "blue").length, 5, "five per team");
  assert.equal(new Set(hs.map((h) => h.id)).size, hs.length, "marker ids unique");
  assert.equal(new Set(hs.map((h) => h.heroId)).size, hs.length, "a hero once per Step");
  assert.ok(!hs.some((h) => h.heroSlug === "../etc" || (h.team as string) === "green"));
  assert.ok(!("evil" in (hs[0] as object)), "unknown fields dropped");
  const paths = s.steps[0]?.paths ?? [];
  assert.equal(paths.length, 1);
  assert.deepEqual(paths[0]?.points, [{ x: 0, y: 0 }, { x: 1, y: 0 }]);
  assert.equal(paths[0]?.side, "neutral");
  assert.equal(paths[0]?.arrow, false);
  const marks = s.steps[0]?.marks ?? [];
  assert.equal(marks.length, 1);
  assert.equal(marks[0]?.radius, 0.25);
  assert.equal(marks[0]?.label.length, 40);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined, "no prototype pollution");
});

test("import caps Steps and points", () => {
  const steps = Array.from({ length: 45 }, (_, i) => ({ id: `s${i}`, name: String(i), heroes: [], paths: [], marks: [] }));
  const r = parseScenarioJson(file({ name: "big", steps }), counter(), 0);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.scenario.steps.length, 30);
  const longPath = { id: "p", points: Array.from({ length: 900 }, (_, i) => ({ x: i / 900, y: 0.5 })) };
  const r2 = parseScenarioJson(file({ name: "p", steps: [{ id: "s", name: "s", heroes: [], paths: [longPath], marks: [] }] }), counter(), 0);
  assert.ok(r2.ok);
  if (r2.ok) assert.equal(r2.scenario.steps[0]?.paths[0]?.points.length, 200);
});

// ---- local persistence ----

test("memory store: save, load, list newest first, rename by saving again, delete", async () => {
  const store = createMemoryStore();
  const a = sample();
  const b = { ...sample(), id: "sc-2", name: "Second", updatedAt: 3000 };
  await store.put(a);
  await store.put(b);
  assert.deepEqual((await store.list()).map((x) => [x.id, x.name, x.steps]), [["sc-2", "Second", 2], ["sc-1", "Dragon fight", 2]]);
  assert.deepEqual(await store.get("sc-1"), a, "what was saved is what loads");
  await store.put({ ...a, name: "Renamed", updatedAt: 4000 });
  assert.equal((await store.list())[0]?.name, "Renamed");
  assert.equal((await store.list()).length, 2, "same id replaces, not adds");
  await store.remove("sc-2");
  assert.equal(await store.get("sc-2"), null);
  assert.equal((await store.list()).length, 1);
});

test("memory store keeps its own copy: later edits of the object do not leak in", async () => {
  const store = createMemoryStore();
  const s = sample();
  await store.put(s);
  s.steps[0]!.name = "mutated";
  const loaded = await store.get("sc-1");
  assert.equal(loaded?.steps[0]?.name, "1");
  loaded!.steps[0]!.name = "also mutated";
  assert.equal((await store.get("sc-1"))?.steps[0]?.name, "1");
});

test("scenario limit: the 51st new scenario is refused, replacing an existing one still works", async () => {
  const store = createMemoryStore();
  for (let i = 0; i < MAX_SCENARIOS; i++) await store.put({ ...sample(), id: `sc-${i}` });
  await assert.rejects(store.put({ ...sample(), id: "one-too-many" }), /scenario_limit/);
  await store.put({ ...sample(), id: "sc-0", name: "still fine" });
  assert.equal((await store.list()).length, MAX_SCENARIOS);
});

test("a damaged record is skipped, not repaired and not a crash", () => {
  assert.equal(readRecord(null), null);
  assert.equal(readRecord({}), null);
  assert.equal(readRecord({ data: "text" }), null);
  assert.equal(readRecord({ data: { id: "has spaces", name: "x", steps: sample().steps } }), null, "bad scenario id");
  assert.equal(readRecord({ data: { id: "ok", name: "x", steps: [] } }), null, "no Steps");
  assert.equal(readRecord({ data: { id: "ok", name: "x", steps: [{ name: "no id" }] } }), null, "Step without a usable id");
  assert.deepEqual(readRecord({ data: sample() }), sample());
});

test("sanitizeScenario keeps the id when loading from the device and asks for a new one otherwise", () => {
  assert.equal(sanitizeScenario(sample(), counter(), 0, true)?.id, "sc-1");
  assert.match(sanitizeScenario(sample(), counter(), 0, false)?.id ?? "", /^gen/);
});

// ---- nothing leaves the device ----

test("the planner's logic modules make no network or Supabase calls", () => {
  const dir = fileURLToPath(new URL("../../src/features/macro/", import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
  assert.ok(files.includes("store.ts") && files.includes("scenario.ts"));
  for (const f of files) {
    const code = readFileSync(dir + f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /supabase|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage/i, f);
  }
});
