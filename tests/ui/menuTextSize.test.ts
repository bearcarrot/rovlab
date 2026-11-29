import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/ui/menuTextSize.test.ts
// Menu text must not shrink when a modal or Coach AI opens (page scroll lock makes some mobile browsers re-run text
// autosizing). It hit the group labels and the install button (1.1.3), then the new "มีอะไรใหม่" button (1.3.0).
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const LOCK = /\[text-size-adjust:none\] \[-webkit-text-size-adjust:none\]/;

test("the Sidebar and the drawer panel switch autosizing off for everything inside, so new menu items are covered", () => {
  const sidebar = read("src/components/layout/Sidebar.tsx");
  const aside = sidebar.match(/<aside className="([^"]+)"/)?.[1] ?? "";
  assert.match(aside, LOCK, "Sidebar <aside>");
  const drawer = read("src/components/layout/MobileDrawer.tsx");
  const panel = drawer.slice(drawer.indexOf('"absolute inset-y-0 left-0 flex'), drawer.indexOf("open ? \"translate-x-0\""));
  assert.match(panel, LOCK, "drawer panel");
});

test("the มีอะไรใหม่ button pins its text like the install button (buttons were the ones that shrank)", () => {
  const s = read("src/features/whatsNew/WhatsNewButton.tsx");
  const button = s.match(/className="(flex min-h-11[^"]+)"/)?.[1] ?? "";
  assert.match(button, /\[font-size:14px!important\] \[line-height:20px!important\]/);
  assert.match(button, LOCK);
  assert.match(s, /<span className="min-w-0 flex-1 whitespace-nowrap">\{t\("มีอะไรใหม่"\)\}<\/span>/);
  assert.match(s, /\[font-size:12px!important\] \[line-height:16px!important\][^"]*">v\{version\}/);
});
