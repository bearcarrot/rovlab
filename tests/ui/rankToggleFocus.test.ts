import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// #537: the Topbar Rank selector must not keep its focus frame after a pointer pick, while keyboard focus stays visible.
// Source-level rule check (same approach as the other tests/ui files): the shared Select is left alone, RankToggle overrides it.

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

test("RankToggle shows its focus frame on :focus-visible only", () => {
  const src = read("src/components/layout/RankToggle.tsx");
  assert.match(src, /focus:ring-0/, "plain :focus must not paint a ring");
  assert.match(src, /focus:border-border/, "plain :focus must not recolor the border");
  assert.match(src, /focus-visible:ring-2/, "keyboard focus keeps a visible ring");
  assert.match(src, /focus-visible:border-accent/, "keyboard focus keeps the gold border");
});

test("the shared Select keeps its :focus styles so other pages are unchanged", () => {
  const src = read("src/components/ui/select.tsx");
  assert.match(src, /focus:border-accent focus:ring-2 focus:ring-accent\/20/);
});
