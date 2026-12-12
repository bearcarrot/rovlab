import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCoachText } from "../../src/features/coach/normalizeCoachText.ts";

test("keeps actual line breaks and normalizes CRLF", () => {
  assert.equal(normalizeCoachText("first\nsecond\r\nthird"), "first\nsecond\nthird");
});

test("converts literal escaped newline sequences to real line breaks", () => {
  assert.equal(normalizeCoachText("first\\nsecond\\r\\nthird\\rfourth"), "first\nsecond\nthird\nfourth");
});

test("leaves ordinary backslashes and text unchanged", () => {
  assert.equal(normalizeCoachText("path\\folder and 2 * 3"), "path\\folder and 2 * 3");
});
