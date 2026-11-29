import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/i18n/switch.test.ts

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the header shows the language switch before the rank switch", () => {
  const header = read("src/components/layout/Header.tsx");
  assert.match(header, /import \{ LanguageToggle \} from "@\/components\/layout\/LanguageToggle";/);
  const a = header.indexOf("<LanguageToggle");
  const b = header.indexOf("<RankToggle");
  assert.ok(a > 0 && b > a, "LanguageToggle renders before RankToggle");
});

test("the switch is a 44px button that names the other language and is never translated", () => {
  const toggle = read("src/components/layout/LanguageToggle.tsx");
  for (const s of ['translate="no"', "aria-label", "h-11", "min-w-11", '"EN"', '"TH"', '"Switch to English"', '"เปลี่ยนเป็นภาษาไทย"', "setLang("]) {
    assert.ok(toggle.includes(s), s);
  }
  assert.match(toggle, /"เปลี่ยนเป็นภาษาไทย".*i18n-ignore/);
});

test("Settings has a real language picker instead of the 1.3.0 Thai-only note", () => {
  const settings = read("src/pages/Settings.tsx");
  assert.ok(!settings.includes("ตอนนี้มีแค่ภาษาไทย"));
  assert.match(settings, /label="ไทย".*i18n-ignore/);
  assert.match(settings, /label="English"/);
  assert.equal((settings.match(/setLang\("(th|en)"\)/g) ?? []).length, 2);
  assert.ok(settings.includes('t("ภาษาที่ใช้แสดง")'));
});
