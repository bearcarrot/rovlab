import { test } from "node:test";
import assert from "node:assert/strict";
import { serverNowWithAge } from "../../src/lib/cacheAge.ts";

// Run: node --experimental-strip-types --test tests/lib/cacheAge.test.ts

const T = "2026-12-02T08:00:00.000Z";

test("a cached copy's Age (seconds) is added to the server time inside it", () => {
  assert.equal(serverNowWithAge(T, "14"), "2026-12-02T08:00:14.000Z");
  assert.equal(serverNowWithAge(T, " 21600 "), "2026-12-02T14:00:00.000Z"); // 6 h in cache = 6 h later
});

test("a fresh response (no Age) or Age 0 keeps the server time as it is", () => {
  assert.equal(serverNowWithAge(T, null), T);
  assert.equal(Date.parse(serverNowWithAge(T, "0")), Date.parse(T));
});

test("Postgres-style timestamps with microseconds and an offset still work", () => {
  assert.equal(serverNowWithAge("2026-12-02T15:00:00.123456+07:00", "60"), "2026-12-02T08:01:00.123Z");
});

test("garbage Age values are ignored, huge ones are capped at 7 days", () => {
  for (const bad of ["", "-5", "1.5", "abc", "12, 13", "1e3"]) assert.equal(serverNowWithAge(T, bad), T, bad);
  assert.equal(serverNowWithAge(T, "999999999"), "2026-12-09T08:00:00.000Z");
});

test("an unparseable server time is returned unchanged", () => {
  assert.equal(serverNowWithAge("not a date", "30"), "not a date");
});
