import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// One choice out of a few, shown as one joined bar (owner's request, 1.5.0): Settings theme and language, Draft mode.
const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");

test("SegmentedControl is one bordered bar of buttons with the chosen one filled gold", () => {
  const src = read("components/ui/segmented-control.tsx");
  assert.match(src, /role="group" aria-label=\{label\}/);
  assert.match(src, /"inline-flex shrink-0 rounded-lg border border-border bg-bg-surface p-0\.5"/);
  assert.match(src, /aria-pressed=\{active\}/);
  assert.match(src, /active \? "bg-accent text-accent-fg" : "text-text-muted hover:text-text"/);
  // tapping the current choice does nothing (no language reload, no new draft)
  assert.match(src, /if \(!active\) onChange\(o\.value\)/);
});

test("Settings picks theme and language with SegmentedControl instead of separate chips", () => {
  const src = read("pages/Settings.tsx");
  assert.doesNotMatch(src, /FilterChip/);
  assert.match(src, /<SegmentedControl\s+label=\{t\("ธีมของแอป"\)\}\s+value=\{themeMode\}\s+onChange=\{setThemeMode\}/);
  assert.match(src, /<div translate="no"[^>]*>\s*<SegmentedControl\s+label=\{t\("ภาษาที่ใช้แสดง"\)\}\s+value=\{lang\}\s+onChange=\{setLang\}/);
  assert.match(src, /\{ value: "th", label: "ไทย" \}, \/\/ i18n-ignore/);
  assert.match(src, /\{ value: "en", label: "English" \}/);
});

test("the Draft mode switch is the same control", () => {
  const src = read("features/draft/ModeSwitch.tsx");
  assert.match(src, /<SegmentedControl\s+label=\{t\("โหมดการดราฟต์"\)\}\s+value=\{rank\}/);
  assert.doesNotMatch(src, /aria-pressed/);
});
