import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELEASES } from "../../src/features/whatsNew/releases.ts";
import { compareVersions } from "../../src/features/whatsNew/decide.ts";

// Run: node --experimental-strip-types --test tests/whatsNew/releases.test.ts

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
const currentReleaseVersion = pkg.version.split(".").slice(0, 2).join(".") + ".0";

test("the newest release note matches the current MAJOR.MINOR release (patch releases need no entry)", () => {
  assert.equal(RELEASES[0]?.version, currentReleaseVersion);
});

test("only MAJOR.MINOR.0 releases are listed", () => {
  for (const r of RELEASES) assert.match(r.version, /^[0-9]+[.][0-9]+[.]0$/);
});

test("every release has a valid in-app destination", () => {
  for (const r of RELEASES) assert.match(r.path, /^\\/[a-z0-9/-]+$/);
  assert.equal(RELEASES[0]?.path, "/find-friend");
});

test("versions and dates are valid and newest first", () => {
  for (const [i, r] of RELEASES.entries()) {
    assert.match(r.version, /^[0-9]+[.][0-9]+[.][0-9]+$/);
    assert.match(r.date, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
    assert.ok(!Number.isNaN(Date.parse(r.date)), r.date);
    const next = RELEASES[i + 1];
    if (next) {
      assert.ok(compareVersions(r.version, next.version) > 0);
      assert.ok(r.date >= next.date);
    }
  }
});

test("items are short Thai sentences", () => {
  for (const r of RELEASES)
    for (const item of r.items) {
      assert.equal(item.text, item.text.trim());
      assert.ok(item.text.length > 0 && item.text.length <= 160);
      assert.match(item.text, /[ก-๙]/, "Thai copy");
    }
});

test("anything about donating is hidden in the Google Play app (Play payments policy)", () => {
  for (const r of RELEASES)
    for (const item of r.items)
      if (/บริจาค|โดเนท|Ko-fi|Easy Donate/i.test(item.text)) assert.equal(item.hideInAndroidApp, true, item.text);
});
