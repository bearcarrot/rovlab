import type { AdminRankRequest } from "../../services/verifiedRank";

// Verified Rank Auto-Approve — SHADOW MODE ONLY (Issue #507).
// Decides whether a request WOULD qualify for auto-approval, so admins can compare it with their own decisions before
// anyone considers turning auto-approval on. Nothing here approves, writes or calls anything: it is a pure function of
// the stored `ai_result` (written once by rank-verification-submit) and the request itself, so the verdict can be
// recomputed at any time and is not stored a second time.
//
// What it is NOT: a check that the screenshot is genuine. `confidence_score` (evidence_consistency_v1) is computed by our
// own code from exact UID / rank matches and image quality (50 + 35 + 15); it is not a confidence returned by the model,
// and 100/100 does not show that an image was not edited. Cross-account OpenID ownership is enforced by the database at
// approval time (unique profiles.verified_openid, OPENID_CONFLICT / OPENID_TAKEN in admin_review_rank_request); this
// shadow check can only see the requests loaded on the admin page.

export const SHADOW_CRITERIA_VERSION = "shadow-v1";

export type ShadowReason =
  | "no_ai" // Gemini failed or was not used: no evidence to judge
  | "uid_unreadable"
  | "uid_mismatch"
  | "rank_unreadable"
  | "rank_mismatch"
  | "image_not_clear"
  | "recommendation" // stored recommendation is not likely_match, or disagrees with the stored match flags
  | "openid_shared"; // another account's request on the page uses the same OpenID

export const SHADOW_REASON_LABEL: Record<ShadowReason, string> = {
  no_ai: "ไม่มีผลวิเคราะห์จาก AI",
  uid_unreadable: "อ่าน UID ไม่ได้",
  uid_mismatch: "UID ไม่ตรงกับที่แจ้ง",
  rank_unreadable: "อ่านแรงค์ไม่ได้",
  rank_mismatch: "แรงค์ไม่ตรงกับที่ขอ",
  image_not_clear: "ภาพไม่ชัด",
  recommendation: "คำแนะนำไม่ใช่ likely_match หรือขัดกับผลตรวจ",
  openid_shared: "OpenID ซ้ำกับคำขอของบัญชีอื่นในรายการนี้",
};

export interface ShadowVerdict {
  eligible: boolean;
  /** Every failed condition, in a fixed order (empty when eligible). */
  reasons: ShadowReason[];
}

type Ai = AdminRankRequest["aiResult"];

/**
 * All conditions must hold; the score alone never decides. `openidShared` comes from shadowOpenIdConflicts().
 * Booleans must be literally `true` (a missing field counts as failed), and the recommendation must agree with them.
 */
export function evaluateShadow(ai: Ai, opts: { openidShared?: boolean } = {}): ShadowVerdict {
  const reasons: ShadowReason[] = [];
  if (!ai) {
    reasons.push("no_ai");
  } else {
    if (ai.uid_readable !== true) reasons.push("uid_unreadable");
    else if (ai.uid_match !== true) reasons.push("uid_mismatch");
    if (ai.rank_readable !== true) reasons.push("rank_unreadable");
    else if (ai.rank_match !== true) reasons.push("rank_mismatch");
    if (ai.image_quality !== "clear") reasons.push("image_not_clear");
    // Flags already failed explain a non-likely_match recommendation; only a recommendation that disagrees with passing
    // flags (or is missing) is its own reason. likely_match with failing flags is caught by the flags above.
    if (reasons.length === 0 && ai.recommendation !== "likely_match") reasons.push("recommendation");
  }
  if (opts.openidShared) reasons.push("openid_shared");
  return { eligible: reasons.length === 0, reasons };
}

/** Request ids whose OpenID (exact string, leading zeros kept) also appears on a request from a different account. */
export function shadowOpenIdConflicts(rows: Pick<AdminRankRequest, "id" | "userId" | "openid">[]): Set<string> {
  const usersByOpenId = new Map<string, Set<string>>();
  for (const r of rows) {
    const users = usersByOpenId.get(r.openid) ?? new Set<string>();
    users.add(r.userId);
    usersByOpenId.set(r.openid, users);
  }
  return new Set(rows.filter((r) => (usersByOpenId.get(r.openid)?.size ?? 0) > 1).map((r) => r.id));
}

export interface ShadowSummary {
  /** Rows looked at (the loaded page only). */
  total: number;
  pending: { eligible: number; notEligible: number };
  /** Shadow said eligible and the admin approved. */
  agreeApprove: number;
  /** Shadow said not eligible and the admin rejected. */
  agreeReject: number;
  /** Shadow said eligible but the admin rejected: an auto-approve here would have been wrong. */
  falsePositive: number;
  /** Shadow said not eligible but the admin approved: left for manual review (safe, but extra work). */
  falseNegative: number;
  /** Shadow said eligible, the admin approved, and the badge was revoked later. */
  eligibleRevoked: number;
  revoked: number;
}

/**
 * Compares the shadow verdict with what admins actually decided. Revoked requests were approved first; they are counted
 * apart so a later revocation is visible instead of being folded into "approved".
 */
export function summarizeShadow(rows: AdminRankRequest[]): ShadowSummary {
  const shared = shadowOpenIdConflicts(rows);
  const s: ShadowSummary = {
    total: rows.length,
    pending: { eligible: 0, notEligible: 0 },
    agreeApprove: 0,
    agreeReject: 0,
    falsePositive: 0,
    falseNegative: 0,
    eligibleRevoked: 0,
    revoked: 0,
  };
  for (const r of rows) {
    const { eligible } = evaluateShadow(r.aiResult, { openidShared: shared.has(r.id) });
    if (r.status === "pending") {
      if (eligible) s.pending.eligible++;
      else s.pending.notEligible++;
    } else if (r.status === "approved") {
      if (eligible) s.agreeApprove++;
      else s.falseNegative++;
    } else if (r.status === "rejected") {
      if (eligible) s.falsePositive++;
      else s.agreeReject++;
    } else if (r.status === "revoked") {
      s.revoked++;
      if (eligible) s.eligibleRevoked++;
    }
  }
  return s;
}
