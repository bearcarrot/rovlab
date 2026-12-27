import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowedFallbackOrigin } from "../../functions/_shared/vercelFallback.ts";

test("Vercel fallback only accepts the dedicated origin alias", () => {
  assert.equal(isAllowedFallbackOrigin("https://rovlab-origin.vercel.app"), true);
  assert.equal(isAllowedFallbackOrigin("https://rovlab-90n52ax9u-bearcarrot.vercel.app"), false);
  assert.equal(isAllowedFallbackOrigin("https://rovlab.vercel.app"), false);
  assert.equal(isAllowedFallbackOrigin("https://rovlab-bearcarrot.vercel.app"), false);
  assert.equal(isAllowedFallbackOrigin("https://attacker.vercel.app"), false);
  assert.equal(isAllowedFallbackOrigin("http://rovlab-origin.vercel.app"), false);
  assert.equal(isAllowedFallbackOrigin("https://rovlab-origin.vercel.app/path"), false);
  assert.equal(isAllowedFallbackOrigin("https://rovlab-origin.vercel.app:8443"), false);
  assert.equal(isAllowedFallbackOrigin(""), false);
});
