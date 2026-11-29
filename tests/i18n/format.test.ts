import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { timeAgo } from "../../src/lib/timeAgo.ts";
import { ROLE_EN } from "../../src/i18n/terms.ts";
import { registerPack } from "../../src/i18n/t.ts";
import shell from "../../src/i18n/en/shell.ts";
import { inScope, listSourceFiles } from "./scan.ts";

// Run: node --experimental-strip-types --test tests/i18n/format.test.ts

const now = Date.parse("2026-11-29T12:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

before(() => registerPack(shell));

test("Thai relative time is unchanged", () => {
  assert.equal(timeAgo(ago(30_000), now), "เมื่อสักครู่");
  assert.equal(timeAgo(ago(5 * MIN), now), "5 นาทีที่แล้ว");
  assert.equal(timeAgo(ago(3 * HOUR), now), "3 ชั่วโมงที่แล้ว");
  assert.equal(timeAgo(ago(2 * DAY), now), "2 วันที่แล้ว");
  assert.match(timeAgo(ago(40 * DAY), now), /2569/); // B.E.
});

test("English relative time, with singulars", () => {
  assert.equal(timeAgo(ago(30_000), now, "en"), "just now");
  assert.equal(timeAgo(ago(MIN), now, "en"), "1 minute ago");
  assert.equal(timeAgo(ago(5 * MIN), now, "en"), "5 minutes ago");
  assert.equal(timeAgo(ago(HOUR), now, "en"), "1 hour ago");
  assert.equal(timeAgo(ago(2 * DAY), now, "en"), "2 days ago");
  assert.equal(timeAgo(ago(DAY), now, "en"), "1 day ago");
  const old = timeAgo(ago(40 * DAY), now, "en");
  assert.match(old, /2026/); // C.E.
  assert.match(old, /Oct/);
});

test("English role names by code", () => {
  assert.deepEqual(ROLE_EN, { fighter: "Fighter", assassin: "Assassin", mage: "Mage", carry: "Carry", tank: "Tank", support: "Support" });
});

test("no hard-coded th-TH locale in UI code (use locale from src/i18n)", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const bad = listSourceFiles(root).filter(inScope).filter((f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8").includes('"th-TH"'));
  assert.deepEqual(bad, []);
});
