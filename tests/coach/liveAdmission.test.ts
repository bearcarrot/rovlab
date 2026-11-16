import { test } from "node:test";
import assert from "node:assert/strict";
import { acquireLiveAdmission, estimateLiveTokens, liveAdmissionSnapshot } from "../../supabase/functions/ai-coach/liveAdmission.ts";

test("estimates token usage conservatively", () => {
  assert.equal(estimateLiveTokens("a".repeat(600)), 2_348);
  assert.ok(estimateLiveTokens("ไทยภาษาไทย") >= 256);
});

test("limits concurrent Live sessions per isolate and releases the slot", () => {
  const release = acquireLiveAdmission("คำถาม Coach AI");
  assert.equal(typeof release, "function");
  assert.equal(acquireLiveAdmission("อีกคำถาม"), null);
  assert.equal(liveAdmissionSnapshot().inFlight, 1);
  release?.();
  assert.equal(liveAdmissionSnapshot().inFlight, 0);
  const next = acquireLiveAdmission("ถามอีกครั้ง");
  assert.equal(typeof next, "function");
  next?.();
});
