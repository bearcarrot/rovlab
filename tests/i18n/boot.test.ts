import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { loadPacks } from "../../src/i18n/loadPacks.ts";
import { _resetPacks, translate } from "../../src/i18n/t.ts";

// Run: node --experimental-strip-types --test tests/i18n/boot.test.ts

beforeEach(() => _resetPacks());

test("loadPacks resolves when a loader rejects, and registers the packs that loaded", async () => {
  const loaders = {
    shell: () => Promise.reject(new Error("offline")),
    heroes: async () => ({ default: { "ก": "A" } }),
  };
  await loadPacks(["shell", "heroes"], loaders, "en");
  assert.equal(translate("en", "ก"), "A");
});

test("loadPacks resolves when a pack name has no loader", async () => {
  await loadPacks(["legal"], {}, "en");
});

test("loadPacks in Thai mode requests nothing", async () => {
  let calls = 0;
  const loaders = { shell: async () => (calls++, { default: {} }) };
  await loadPacks(["shell"], loaders, "th");
  await loadPacks(["shell"], loaders); // default lang is "th" in node
  assert.equal(calls, 0);
});
