import assert from "node:assert/strict";
import test from "node:test";
import { MAP_ASPECT_FALLBACK, MAP_URL } from "../../src/features/macro/coords.ts";
import type { Step } from "../../src/features/macro/scenario.ts";
import { macroTemplate, type MacroImageData } from "../../src/lib/share-image/templates/macro.ts";

const step: Step = {
  id: "step-1",
  name: "1",
  heroes: [{ id: "marker-1", heroId: "hero-1", heroSlug: "hero-one", team: "blue", x: 0.25, y: 0.5 }],
  paths: [],
  marks: [],
};
const data: MacroImageData = {
  scenarioName: "Test plan",
  step,
  heroes: [{ marker: step.heroes[0], hero: { id: "hero-1", name: "Hero One", icon: "https://assets.rovlab.app/hero-icons/hero-one.webp" } }],
};

test("Macro Planner export includes the R2 map and placed hero icons", () => {
  assert.deepEqual(macroTemplate.collectImageUrls(data), [
    MAP_URL,
    "https://assets.rovlab.app/hero-icons/hero-one.webp",
  ]);
});

test("Macro Planner export height preserves the native map aspect ratio", () => {
  const expectedMapHeight = (macroTemplate.width - 80) / MAP_ASPECT_FALLBACK;
  assert.equal(macroTemplate.heightFor?.(data), 116 + expectedMapHeight + 74);
});

test("Macro Planner export draws the same zone, Eye, Map Pin, and outlined hero labels as the live map", () => {
  const calls = new Map<string, unknown[][]>();
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get(_target, key) {
      if (key === "measureText") return (value: string) => ({ width: value.length * 10 });
      if (key === "setLineDash" || key === "fillRect" || key === "beginPath" || key === "moveTo" || key === "lineTo" ||
          key === "arc" || key === "bezierCurveTo" || key === "stroke" || key === "fill" || key === "closePath" ||
          key === "arcTo" || key === "clip" || key === "fillText" || key === "strokeText" || key === "drawImage" || key === "save" ||
          key === "restore" || key === "translate" || key === "scale") {
        return (...args: unknown[]) => {
          const name = String(key);
          calls.set(name, [...(calls.get(name) ?? []), args]);
        };
      }
      return undefined;
    },
    set(target, key, value) {
      Reflect.set(target, key, value);
      return true;
    },
  });
  const marks = [
    { id: "zone", kind: "zone" as const, side: "neutral" as const, x: 0.3, y: 0.3, radius: 0.09, label: "Zone" },
    { id: "eye", kind: "pin" as const, side: "neutral" as const, x: 0.5, y: 0.5, radius: 0.025, label: "Eye" },
    { id: "pin", kind: "pin" as const, side: "neutral" as const, x: 0.7, y: 0.7, radius: 0.018, label: "Objective" },
  ];
  const drawStep: Step = { ...step, marks };
  macroTemplate.draw(
    { ctx, width: macroTemplate.width, height: macroTemplate.height, images: new Map() },
    { ...data, step: drawStep, heroes: data.heroes }
  );

  const dashCalls = calls.get("setLineDash") ?? [];
  assert.ok(dashCalls.some(([dash]) => Array.isArray(dash) && dash.length === 2), "Zone uses a dashed outline");
  assert.ok(dashCalls.some(([dash]) => Array.isArray(dash) && dash.length === 0), "solid markers reset the dash");
  assert.ok((calls.get("bezierCurveTo")?.length ?? 0) >= 4, "Eye and Map Pin use distinct vector glyphs");
  assert.equal(calls.get("strokeText")?.length, 1, "hero name has the same outlined label treatment as the live SVG");
});
