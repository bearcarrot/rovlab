import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/matches/reviewTableOverflow.test.ts
// 1.5.4: after uploading a screenshot, iPhone Safari showed an empty strip on the right of Game Analysis. The review table
// is 720px wide inside a horizontal scroll box, and its K/D/A/Gold/rating headers carry sr-only labels (position: absolute).
// With no positioned ancestor those labels escaped the scroll box and every overflow clip above it, so the page grew wider
// than the phone. The scroll box must be `relative` so they stay inside it.
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("the review table's scroll box is a containing block, so sr-only header labels cannot widen the page", () => {
  const s = read("src/features/matches/ScanReview.tsx");
  const box = s.match(/<div className="([^"]*overflow-x-auto[^"]*)">\s*<table className="[^"]*min-w-\[720px\]/)?.[1];
  assert.ok(box, "scroll box around the 720px review table");
  assert.match(box, /(^|\s)relative(\s|$)/);
});
