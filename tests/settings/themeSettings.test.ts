import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Spec §6: Settings has a theme section with System / Dark / Light chips; switching applies at once; reset → System.
const src = readFileSync(new URL("../../src/pages/Settings.tsx", import.meta.url), "utf8");

test("Settings has a theme section with three choices wired to setThemeMode", () => {
  assert.ok(src.includes('<Section title={t("ธีม")}>'));
  assert.match(src, /value=\{themeMode\}\s+onChange=\{setThemeMode\}/);
  for (const [label, mode] of [["ตามระบบ", "system"], ["มืด", "dark"], ["สว่าง", "light"]]) {
    assert.ok(src.includes(`{ value: "${mode}", label: t("${label}") }`), label);
  }
  assert.match(src, /useState<ThemeMode>\(readThemeMode\)/);
});

test("the chips follow theme changes made elsewhere, and reset goes back to System", () => {
  assert.match(src, /addEventListener\(THEME_CHANGE_EVENT/);
  assert.match(src, /setThemeModeState\("system"\)/);
});
