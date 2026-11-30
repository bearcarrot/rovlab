import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/i18n/switch.test.ts

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const walk = (dir: string): string[] =>
  readdirSync(new URL(`../../${dir}`, import.meta.url)).flatMap((name) => {
    const p = `${dir}/${name}`;
    return statSync(new URL(`../../${p}`, import.meta.url)).isDirectory() ? walk(p) : [p];
  });

test("the language is changed only in Settings: no switch in the header (owner, 1.5.2)", () => {
  const header = read("src/components/layout/Header.tsx");
  assert.ok(!header.includes("LanguageToggle"), "header has no language switch");
  assert.ok(!existsSync(new URL("../../src/components/layout/LanguageToggle.tsx", import.meta.url)), "component removed");
  const callers = walk("src").filter((f) => /\.tsx?$/.test(f) && !f.startsWith("src/i18n/") && /\bsetLang\b/.test(read(f)));
  assert.deepEqual(callers, ["src/pages/Settings.tsx"]);
  // What's New history must not send players to a button that is gone
  const releases = read("src/features/whatsNew/releases.ts");
  assert.ok(!releases.includes("ปุ่ม EN"));
  assert.ok(releases.includes('"เลือกภาษาอังกฤษได้แล้วในหน้าตั้งค่า"'));
});

test("Settings has a real language picker instead of the 1.3.0 Thai-only note", () => {
  const settings = read("src/pages/Settings.tsx");
  assert.ok(!settings.includes("ตอนนี้มีแค่ภาษาไทย"));
  assert.match(settings, /\{ value: "th", label: "ไทย" \},.*i18n-ignore/);
  assert.match(settings, /\{ value: "en", label: "English" \}/);
  assert.match(settings, /value=\{lang\}\s+onChange=\{setLang\}/);
  assert.ok(settings.includes('t("ภาษาที่ใช้แสดง")'));
});
