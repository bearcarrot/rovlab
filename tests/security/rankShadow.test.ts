import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateShadow, shadowOpenIdConflicts, summarizeShadow } from "../../src/features/admin/rankShadow.ts";

// Run: node --experimental-strip-types --test tests/security/rankShadow.test.ts
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const strong = {
  uid_readable: true,
  detected_uid: "000123",
  rank_readable: true,
  detected_rank: "supreme",
  image_quality: "clear",
  uid_match: true,
  rank_match: true,
  recommendation: "likely_match" as const,
  confidence_score: 100,
  confidence_type: "evidence_consistency_v1" as const,
};
let seq = 0;
const row = (o: Record<string, unknown> = {}) =>
  ({
    id: `r${seq++}`, userId: `u${seq}`, displayName: null, handle: null, openid: `open-${seq}`, requestedRank: "supreme",
    status: "pending", decisionReason: null, createdAt: "2026-11-20T00:00:00Z", reviewedAt: null, aiResult: strong,
    aiModel: "m", expiresAt: null, totalCount: 0, ...o,
  }) as never;

test("shadow: eligible only when every stored check passes", () => {
  assert.deepEqual(evaluateShadow(strong), { eligible: true, reasons: [] });
  // the score is not part of the rule: rows from an older prompt without a score can still qualify
  assert.equal(evaluateShadow({ ...strong, confidence_score: undefined }).eligible, true);
});

test("shadow: each failed condition is reported, missing fields count as failed", () => {
  assert.deepEqual(evaluateShadow(null).reasons, ["no_ai"]);
  assert.deepEqual(evaluateShadow({ ...strong, uid_readable: false, uid_match: false, recommendation: "manual_review" }).reasons, ["uid_unreadable"]);
  assert.deepEqual(evaluateShadow({ ...strong, uid_match: false, recommendation: "mismatch" }).reasons, ["uid_mismatch"]);
  assert.deepEqual(evaluateShadow({ ...strong, rank_match: false, recommendation: "mismatch" }).reasons, ["rank_mismatch"]);
  assert.deepEqual(evaluateShadow({ ...strong, rank_readable: undefined }).reasons, ["rank_unreadable"]);
  assert.deepEqual(evaluateShadow({ ...strong, image_quality: "blurry" }).reasons, ["image_not_clear"]);
  assert.deepEqual(evaluateShadow({ ...strong, image_quality: undefined }).reasons, ["image_not_clear"]);
});

test("shadow: a recommendation that disagrees with passing flags is not waved through", () => {
  assert.deepEqual(evaluateShadow({ ...strong, recommendation: "manual_review" }).reasons, ["recommendation"]);
  assert.deepEqual(evaluateShadow({ ...strong, recommendation: undefined }).reasons, ["recommendation"]);
  // likely_match with a failed flag is still rejected by the flag itself
  assert.equal(evaluateShadow({ ...strong, uid_match: false }).eligible, false);
});

test("shadow: OpenID shared with another account blocks eligibility; same account does not", () => {
  const a = row({ userId: "A", openid: "007" });
  const b = row({ userId: "B", openid: "007" });
  const c = row({ userId: "A", openid: "008" });
  const d = row({ userId: "A", openid: "008" });
  const e = row({ userId: "C", openid: "7" }); // different string: leading zeros matter
  const ids = shadowOpenIdConflicts([a, b, c, d, e]);
  assert.deepEqual([...ids].sort(), [(a as any).id, (b as any).id].sort());
  assert.deepEqual(evaluateShadow(strong, { openidShared: true }).reasons, ["openid_shared"]);
});

test("shadow summary compares the verdict with admin decisions", () => {
  const weak = { ...strong, rank_match: false, recommendation: "mismatch" as const };
  const s = summarizeShadow([
    row({ status: "pending" }),
    row({ status: "pending", aiResult: null }),
    row({ status: "approved" }), // agree
    row({ status: "approved", aiResult: weak }), // false negative (safe: manual review)
    row({ status: "rejected", aiResult: null }), // agree
    row({ status: "rejected" }), // false positive
    row({ status: "revoked" }), // eligible, later revoked
  ]);
  assert.deepEqual(s, {
    total: 7,
    pending: { eligible: 1, notEligible: 1 },
    agreeApprove: 1,
    agreeReject: 1,
    falsePositive: 1,
    falseNegative: 1,
    eligibleRevoked: 1,
    revoked: 1,
  });
});

test("shadow mode never approves or writes anything", () => {
  const shadow = read("../../src/features/admin/rankShadow.ts");
  assert.doesNotMatch(shadow, /^import (?!type)/m); // type-only imports: no client, no service calls
  assert.doesNotMatch(shadow, /supabase|rpc\(|fetch\(|reviewRankRequest/);
  const page = read("../../src/pages/AdminVerifiedRank.tsx");
  // the only approve path is still the admin's own button with an explicit expiry
  assert.equal((page.match(/reviewRankRequest\(/g) ?? []).length, 1);
  assert.match(page, /if \(decision === "approve" && !expiry\)/);
  assert.match(page, /Shadow Mode/);
  const submit = read("../../supabase/functions/rank-verification-submit/index.ts");
  assert.match(submit, /status: "pending"/);
  assert.doesNotMatch(submit, /status: "approved"/);
});
