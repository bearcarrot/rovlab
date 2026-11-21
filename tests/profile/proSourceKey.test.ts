import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PRO_SOURCE_KEY, isValidProSourcePage, proDbRank } from "../../src/features/proStats/sourceKey.ts";

test("RPL keeps the legacy pro rank bucket for older app versions", () => {
  assert.equal(proDbRank(DEFAULT_PRO_SOURCE_KEY), "pro");
});

test("other tournaments get an isolated rank_tier namespace", () => {
  assert.equal(proDbRank("AIC/2026/Statistics"), "pro:AIC/2026/Statistics");
  assert.notEqual(proDbRank("AIC/2026/Statistics"), proDbRank(DEFAULT_PRO_SOURCE_KEY));
});

test("source page validation accepts only safe relative Statistics paths", () => {
  assert.equal(isValidProSourcePage("AIC_2026/Wildcard/Statistics"), true);
  assert.equal(isValidProSourcePage("../AIC/Statistics"), false);
  assert.equal(isValidProSourcePage("https://liquipedia.net/AIC/Statistics"), false);
  assert.equal(isValidProSourcePage("AIC/Overview"), false);
});
