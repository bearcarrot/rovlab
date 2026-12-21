import { test } from "node:test";
import assert from "node:assert/strict";
import { formatUpdatedAt } from "../../src/features/home/formatUpdatedAt.ts";

test("formats date-only values", () => {
  assert.equal(formatUpdatedAt("2026-12-10", "en-US"), "Dec 10, 2026");
});

test("formats ISO timestamps without appending a second time component", () => {
  assert.equal(formatUpdatedAt("2026-12-10T08:30:00.000Z", "en-US"), "Dec 10, 2026");
});

test("omits empty and invalid timestamps", () => {
  assert.equal(formatUpdatedAt(null), null);
  assert.equal(formatUpdatedAt(""), null);
  assert.equal(formatUpdatedAt("not-a-date"), null);
});
