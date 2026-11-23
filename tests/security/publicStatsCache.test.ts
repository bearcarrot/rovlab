import { test } from "node:test";
import assert from "node:assert/strict";
import { secondsUntilBangkokMidnight } from "../../api/public-stats.ts";

test("account-count cache expires exactly at the next Bangkok midnight", () => {
  assert.equal(secondsUntilBangkokMidnight(Date.parse("2026-11-23T16:59:59Z")), 1);
  assert.equal(secondsUntilBangkokMidnight(Date.parse("2026-11-23T16:59:59.999Z")), 1);
  assert.equal(secondsUntilBangkokMidnight(Date.parse("2026-11-23T17:00:00Z")), 86400);
  assert.equal(secondsUntilBangkokMidnight(Date.parse("2026-11-23T17:00:01Z")), 86399);
});

test("Bangkok midnight calculation handles the UTC date boundary", () => {
  assert.equal(secondsUntilBangkokMidnight(Date.parse("2026-11-23T00:00:00Z")), 61200);
  assert.equal(secondsUntilBangkokMidnight(Date.parse("2026-11-23T16:00:00Z")), 3600);
});
