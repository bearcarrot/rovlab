import { test } from "node:test";
import assert from "node:assert/strict";
import { draftAssistantTemplate, type DraftImageData } from "../../src/lib/share-image/templates/draft-assistant.ts";

const data = (aiCoach: string | null = null): DraftImageData => ({
  mine: Array(5).fill(null),
  enemy: Array(5).fill(null),
  recs: [],
  meters: [],
  damage: { physical: 0, magic: 0, enemyPhysical: 0, enemyMagic: 0 },
  winProbability: null,
  gaps: [],
  combos: [],
  matchups: [],
  bans: { mine: [], enemy: [] },
  modeLabel: "โหมดเติมทีม",
  contextLabel: "เกมเดียว",
  aiCoach,
  generatedDate: "2026-11-14",
});

test("Draft Assistant share image uses a landscape 16:9 base canvas", () => {
  assert.equal(draftAssistantTemplate.width, 1600);
  assert.equal(draftAssistantTemplate.height, 900);
  assert.equal(draftAssistantTemplate.width / draftAssistantTemplate.height, 16 / 9);
});

test("Draft Assistant share image reserves extra height only when Coach AI is included", () => {
  assert.equal(draftAssistantTemplate.heightFor?.(data()), 900);
  assert.equal(draftAssistantTemplate.heightFor?.(data("ผลวิเคราะห์")), 980);
});
