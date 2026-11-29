import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELEASES } from "../../src/features/whatsNew/releases.ts";
import { compareVersions } from "../../src/features/whatsNew/decide.ts";

// Run: node --experimental-strip-types --test tests/whatsNew/releases.test.ts

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

test("the newest release note is the version being shipped (bumping package.json needs a RELEASES entry)", () => {
  assert.equal(RELEASES[0]?.version, pkg.version);
});

test("versions and dates are valid and newest first", () => {
  for (const [i, r] of RELEASES.entries()) {
    assert.match(r.version, /^\d+\.\d+\.\d+$/);
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(r.date)), r.date);
    const next = RELEASES[i + 1];
    if (next) {
      assert.ok(compareVersions(r.version, next.version) > 0, `${r.version} before ${next.version}`);
      assert.ok(r.date >= next.date, `${r.version} date`);
    }
  }
});

test("items are short Thai sentences", () => {
  for (const r of RELEASES)
    for (const item of r.items) {
      assert.equal(item.text, item.text.trim());
      assert.ok(item.text.length > 0 && item.text.length <= 160, `${r.version}: ${item.text.length} chars`);
      assert.match(item.text, /[฀-๿]/, "Thai copy");
    }
});

test("anything about donating is hidden in the Google Play app (Play payments policy)", () => {
  for (const r of RELEASES)
    for (const item of r.items)
      if (/บริจาค|โดเนท|Ko-fi|Easy Donate/i.test(item.text)) assert.equal(item.hideInAndroidApp, true, item.text);
});
