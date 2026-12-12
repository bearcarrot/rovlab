import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isScanImageCountAllowed, MAX_SCAN_IMAGES } from "../../src/features/matches/scanLimit.ts";

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("Game Analysis accepts one to three images and rejects every larger batch", () => {
  assert.equal(MAX_SCAN_IMAGES, 3);
  for (let count = 1; count <= MAX_SCAN_IMAGES; count++) assert.equal(isScanImageCountAllowed(count), true);
  for (const count of [0, 4, 5, 10, -1, 1.5]) assert.equal(isScanImageCountAllowed(count), false);
});

test("the page and service both enforce the same limit before an OCR request", () => {
  const page = read("src/pages/Matches.tsx");
  const service = read("src/services/matches.ts");
  assert.match(page, /isScanImageCountAllowed\(files\.length\)/);
  assert.match(service, /isScanImageCountAllowed\(images\.length\)/);
  assert.match(service, /เลือกได้ครั้งละไม่เกิน 3 รูป/);
});

test("the Edge Function independently rejects more than three images before Gemini", () => {
  const edge = read("supabase/functions/scoreboard-ocr/index.ts");
  assert.match(edge, /const MAX_IMAGES = 3/);
  assert.match(edge, /rawImages\.length > MAX_IMAGES/);
  assert.ok(edge.indexOf("rawImages.length > MAX_IMAGES") < edge.indexOf("await callGemini(images"));
});
