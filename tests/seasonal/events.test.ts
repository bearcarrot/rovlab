import { test } from "node:test";
import assert from "node:assert/strict";
import { getActiveSeasonalEvents, getTopSeasonalEvent, isSeasonalEventActive } from "../../src/features/seasonal/events.ts";

const utc = (value: string) => Date.parse(value);

test("Loy Krathong is active for the full Thailand date on 24 Nov 2026", () => {
  assert.equal(isSeasonalEventActive("loy-krathong", utc("2026-11-23T17:00:00.000Z")), true);
  assert.equal(isSeasonalEventActive("loy-krathong", utc("2026-11-24T12:00:00.000Z")), true);
  assert.equal(isSeasonalEventActive("loy-krathong", utc("2026-11-24T16:59:59.999Z")), true);
  assert.equal(isSeasonalEventActive("loy-krathong", utc("2026-11-24T17:00:00.000Z")), false);
});

test("Christmas repeats annually on 25 Dec in Thailand local time only", () => {
  for (const year of [2026, 2027, 2030]) {
    assert.equal(isSeasonalEventActive("christmas", utc(`${year}-12-24T16:59:59.999Z`)), false);
    assert.equal(isSeasonalEventActive("christmas", utc(`${year}-12-24T17:00:00.000Z`)), true);
    assert.equal(isSeasonalEventActive("christmas", utc(`${year}-12-25T12:00:00.000Z`)), true);
    assert.equal(isSeasonalEventActive("christmas", utc(`${year}-12-25T16:59:59.999Z`)), true);
    assert.equal(isSeasonalEventActive("christmas", utc(`${year}-12-25T17:00:00.000Z`)), false);
  }
});

test("New Year repeats annually and has the highest priority", () => {
  const active = getActiveSeasonalEvents(utc("2027-12-31T16:59:55.000Z"));
  assert.deepEqual(active.map((event) => event.id), ["new-year"]);
  assert.equal(getTopSeasonalEvent(utc("2027-12-31T16:59:55.000Z"))?.id, "new-year");
});

test("events outside their configured windows are inactive", () => {
  assert.deepEqual(getActiveSeasonalEvents(utc("2026-11-17T12:00:00.000Z")), []);
  assert.equal(isSeasonalEventActive("christmas", utc("2026-12-26T12:00:00.000Z")), false);
});

test("invalid timestamps never activate an event", () => {
  assert.deepEqual(getActiveSeasonalEvents(Number.NaN), []);
  assert.equal(getTopSeasonalEvent(Number.NaN), null);
});
