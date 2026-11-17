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

test("events outside their configured windows are inactive", () => {
  assert.deepEqual(getActiveSeasonalEvents(utc("2026-11-17T12:00:00.000Z")), []);
  assert.equal(isSeasonalEventActive("christmas", utc("2026-12-23T16:59:59.999Z")), false);
});

test("New Year has the highest priority while Christmas ambience overlaps the countdown", () => {
  const active = getActiveSeasonalEvents(utc("2026-12-31T16:59:55.000Z"));
  assert.deepEqual(active.map((event) => event.id), ["new-year", "christmas"]);
  assert.equal(getTopSeasonalEvent(utc("2026-12-31T16:59:55.000Z"))?.id, "new-year");
});

test("invalid timestamps never activate an event", () => {
  assert.deepEqual(getActiveSeasonalEvents(Number.NaN), []);
  assert.equal(getTopSeasonalEvent(Number.NaN), null);
});
