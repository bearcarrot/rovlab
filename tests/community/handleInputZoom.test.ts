import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/community/handleInputZoom.test.ts
// iPhone Safari zooms the page in when a focused text field is smaller than 16px. The username (@handle) field inherited
// text-sm (14px) from its wrapper, so typing zoomed in (1.5.4). Same rule as the shared Input: 16px on phones, 14px from sm.
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the @handle field is 16px on phones so iOS does not zoom while typing", () => {
  const s = read("src/features/community/HandleCard.tsx");
  const wrapper = s.match(/<div className="([^"]*focus-within:[^"]*)">\s*<span[^>]*>@<\/span>\s*<input/)?.[1];
  assert.ok(wrapper, "wrapper around the @ prefix and the input");
  const input = s.match(/<input[\s\S]*?className="([^"]+)"/)?.[1] ?? "";
  const classes = `${wrapper} ${input}`.split(/\s+/);
  assert.ok(classes.includes("text-base"), "text-base (16px) on phones");
  assert.ok(!classes.includes("text-sm"), "no bare text-sm: that is 14px on phones");
  assert.ok(classes.includes("sm:text-sm"), "back to 14px from sm, like the shared Input");
});
