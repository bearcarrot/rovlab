import test from "node:test";
import assert from "node:assert/strict";
import { coverKey, coverPublicUrl, ownCoverKey } from "../../supabase/functions/_shared/coverKey.ts";
const id = "123e4567-e89b-12d3-a456-426614174000";
const base = "https://assets.rovlab.app";
test("cover keys are isolated by user and immutable timestamp", () => {
  assert.equal(coverKey(id, 1766000000000, "jpg"), `covers/${id}/1766000000000.jpg`);
  assert.equal(coverPublicUrl(base, "covers/x.webp"), "https://assets.rovlab.app/covers/x.webp");
});
test("only the current user's own R2 cover URL can be deleted", () => {
  const url = coverPublicUrl(base, coverKey(id, 1766000000000, "webp"));
  assert.equal(ownCoverKey(url, id, base), `covers/${id}/1766000000000.webp`);
  assert.equal(ownCoverKey(url, "223e4567-e89b-12d3-a456-426614174000", base), null);
  assert.equal(ownCoverKey("https://example.com/covers/x.jpg", id, base), null);
  assert.equal(ownCoverKey("https://assets.rovlab.app/avatars/x.jpg", id, base), null);
});
