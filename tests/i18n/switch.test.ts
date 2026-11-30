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

test("the switch is a dropdown the same height as the rank select with flags in the button and the menu, never translated", () => {
  const toggle = read("src/components/layout/LanguageToggle.tsx");
  for (const s of ['translate="no"', "aria-label", "h-9", "DropdownMenu", "DropdownMenuTrigger", "DropdownMenuItem", "<Flag", '"English"', '"ไทย"', "setLang(", "aria-checked"]) {
    assert.ok(toggle.includes(s), s);
  }
  // Flags are inline SVG: Windows doesn't draw flag emoji.
  assert.ok(!/🇹🇭|🇬🇧|🇺🇸/.test(toggle));
  assert.match(toggle, /"ไทย".*i18n-ignore/);
  assert.match(toggle, /<Flag lang=\{lang\}/, "the trigger shows the current language's flag");
});

test("Settings has a real language picker instead of the 1.3.0 Thai-only note", () => {
  const settings = read("src/pages/Settings.tsx");
  assert.ok(!settings.includes("ตอนนี้มีแค่ภาษาไทย"));
  assert.match(settings, /\{ value: "th", label: "ไทย" \},.*i18n-ignore/);
  assert.match(settings, /\{ value: "en", label: "English" \}/);
  assert.match(settings, /value=\{lang\}\s+onChange=\{setLang\}/);
  assert.ok(settings.includes('t("ภาษาที่ใช้แสดง")'));
});
