import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/matches/reviewInputZoom.test.ts
// iPhone Safari zooms the page in when a focused field is smaller than 16px. These fields were text-sm (14px) on phones
// (1.5.4). Rule, same as the shared Input: text-base (16px) on phones, sm:text-sm from sm.
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

function assertPhone16(classes: string, where: string) {
  const list = classes.split(/\s+/);
  assert.ok(list.includes("text-base"), `${where}: text-base (16px) on phones`);
  assert.ok(!list.includes("text-sm") && !list.includes("text-xs"), `${where}: no bare text-sm / text-xs`);
  assert.ok(list.includes("sm:text-sm"), `${where}: 14px from sm`);
}

test("Game Analysis review fields (result, score, time, date, K/D/A/Gold/rating, hero name) share a 16px FIELD", () => {
  const s = read("src/features/matches/ScanReview.tsx");
  const field = s.match(/const FIELD =\s*"([^"]+)"/)?.[1];
  assert.ok(field, "FIELD class in ScanReview");
  assertPhone16(field, "ScanReview FIELD");
  // every text field in the review uses FIELD: the hero box, Num and the result / time / date fields
  assert.match(s, /<HeroCombobox[\s\S]*?className=\{cn\(\s*FIELD,/);
  assert.match(s, /className=\{cn\(FIELD, "text-right tabular-nums", className\)\}/);
  assert.equal(s.match(/className=\{FIELD\}/g)?.length, 3, "result select, game time and match date");
});

test("the item search box in the item picker is 16px on phones", () => {
  const s = read("src/features/matches/ItemPicker.tsx");
  const search = s.match(/ref=\{searchRef\}[\s\S]*?className="([^"]+)"/)?.[1];
  assert.ok(search, "search input class");
  assertPhone16(search, "ItemPicker search");
});

test("the time box in the date-time picker is 16px on phones", () => {
  const s = read("src/components/ui/date-time-picker.tsx");
  const time = s.match(/type="time"[\s\S]*?className="([^"]+)"/)?.[1];
  assert.ok(time, "time input class");
  assertPhone16(time, "DateTimePicker time");
});
