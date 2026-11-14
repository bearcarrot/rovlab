import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DRAFT_SHARE_AI_HEIGHT, DRAFT_SHARE_HEIGHT, DRAFT_SHARE_WIDTH, draftShareHeight,
} from "../../src/lib/share-image/templates/draftLayout.ts";

test("Draft Assistant share image uses a landscape 16:9 base canvas", () => {
  assert.equal(DRAFT_SHARE_WIDTH, 1600);
  assert.equal(DRAFT_SHARE_HEIGHT, 900);
  assert.equal(DRAFT_SHARE_WIDTH / DRAFT_SHARE_HEIGHT, 16 / 9);
});

test("Draft Assistant share image reserves extra height only when Coach AI is included", () => {
  assert.equal(draftShareHeight(), DRAFT_SHARE_HEIGHT);
  assert.equal(draftShareHeight(null), DRAFT_SHARE_HEIGHT);
  assert.equal(draftShareHeight("ผลวิเคราะห์"), DRAFT_SHARE_AI_HEIGHT);
});
