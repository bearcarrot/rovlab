import { test } from "node:test";
import assert from "node:assert/strict";
import { FORTUNE_DECK, drawDailyChoices, getBangkokDateKey } from "../../src/features/home/dailyFortune.ts";

test("the RoV fortune deck contains all 22 Major Arcana cards", () => {
  assert.equal(FORTUNE_DECK.length, 22);
  assert.equal(new Set(FORTUNE_DECK.map((card) => card.id)).size, 22);
  assert.ok(FORTUNE_DECK.every((card) => card.fortune.length > 0));
});

test("daily selection offers three distinct cards", () => {
  const choices = drawDailyChoices(() => 0.42);
  assert.equal(choices.length, 3);
  assert.equal(new Set(choices).size, 3);
  assert.ok(choices.every((id) => FORTUNE_DECK.some((card) => card.id === id)));
});

test("the daily reset follows Thailand midnight rather than UTC midnight", () => {
  assert.equal(getBangkokDateKey(new Date("2026-12-09T16:59:59.999Z")), "2026-12-09");
  assert.equal(getBangkokDateKey(new Date("2026-12-09T17:00:00.000Z")), "2026-12-10");
});
