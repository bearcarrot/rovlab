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
