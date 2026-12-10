import { test } from "node:test";
import assert from "node:assert/strict";
import { FORTUNE_DECK, drawDailyChoices, getBangkokDateKey, parseDailyFortune } from "../../src/features/home/dailyFortune.ts";
import enShell from "../../src/i18n/en/shell.ts";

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


test("localStorage parser accepts a valid same-day selection", () => {
  const saved = { date: "2026-12-10", choices: ["fool", "magician", "world"], selectedCardId: "magician" };
  assert.deepEqual(parseDailyFortune(JSON.stringify(saved), "2026-12-10"), saved);
});

test("localStorage parser safely replaces malformed, stale, or invalid data", () => {
  for (const raw of [
    "{not-json",
    JSON.stringify({ date: "2026-12-09", choices: ["fool", "magician", "world"], selectedCardId: null }),
    JSON.stringify({ date: "2026-12-10", choices: ["fool", "fool", "world"], selectedCardId: null }),
    JSON.stringify({ date: "2026-12-10", choices: ["fool", "magician", "world"], selectedCardId: "death" }),
  ]) {
    const parsed = parseDailyFortune(raw, "2026-12-10");
    assert.equal(parsed.date, "2026-12-10");
    assert.equal(parsed.choices.length, 3);
    assert.equal(new Set(parsed.choices).size, 3);
    assert.equal(parsed.selectedCardId, null);
  }
  const empty = parseDailyFortune(null, "2026-12-10");
  assert.equal(empty.date, "2026-12-10");
  assert.equal(empty.choices.length, 3);
});

test("every fortune has an English translation", () => {
  for (const card of FORTUNE_DECK) {
    assert.equal(typeof enShell[card.fortune], "string", `Missing English translation for ${card.id}`);
    assert.notEqual(enShell[card.fortune], card.fortune, `Untranslated fortune for ${card.id}`);
  }
});
