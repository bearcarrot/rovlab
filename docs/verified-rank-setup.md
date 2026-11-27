# Verified Rank setup and test plan

The three database migrations are applied to the Production Supabase project. Both Verified Rank Edge Functions are deployed with JWT verification enabled, and the member/Admin UI is live in the Production deployment.

## Required R2 setup

The separate bucket `rovlab-rank-evidence` exists in APAC. Its `r2.dev` public endpoint is disabled and it has no custom domains. The Vercel Production environment and Supabase Edge Function secrets are configured with `R2_RANK_EVIDENCE_BUCKET=rovlab-rank-evidence`. Do not use `rovlab-assets` or enable public bucket access.

Reuse the existing Supabase Edge Function secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY`. The existing API token is configured for All Buckets, so no new token or duplicate credentials are needed. Add only:

- `R2_RANK_EVIDENCE_BUCKET` — exact private bucket name (`rovlab-rank-evidence`)

Keep the evidence bucket private and do not expose it through a public domain.

## Required Supabase Edge Function secrets

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Add:

- `GEMINI_API_KEY`
- `GEMINI_RANK_MODEL` (optional; default: `gemini-3.1-flash-lite`)
- `RANK_VERIFY_USER_DAILY_LIMIT` (optional; default: `2`)
- `RANK_VERIFY_GLOBAL_DAILY_LIMIT` (optional; default: `100`)
- `RANK_VERIFY_COOLDOWN_SECONDS` (optional; default: `30`)

The feature uses its own quota tables/functions. It does not consume or alter the existing scoreboard OCR quota. Quota counts accepted submissions (not only successful OCR); it is refunded only when upload or request persistence fails.

## Edge Functions

The database migrations have already been applied to Production. Deploy these functions after confirming the existing R2 secrets, the `R2_RANK_EVIDENCE_BUCKET` name, and `GEMINI_API_KEY` are present in Supabase:

- `rank-verification-submit` — authenticated member submission, private R2 upload, one Gemini OCR attempt in Shadow Mode, request insert.
- `rank-verification-evidence` — authenticated Admin-only streaming of a private evidence object.

Both functions verify the caller in their own code. Keep JWT verification enabled.

## Manual test checklist

Use test accounts and test evidence only.

1. Production migrations `verified_rank_db`, `verified_rank_quota`, and `verified_rank_community_badges` are applied. Schema smoke tests passed.
2. Confirm new request/event/quota tables have RLS enabled and no direct `anon`/`authenticated` table grants (verified in Production).
3. Confirm an ordinary member cannot call any `admin_*` rank RPC, read another member's request, read an evidence object, or change `profiles.verified_rank*`. Admin RPCs include internal `is_admin()` checks.
4. Submit a clear profile screenshot whose bottom UID exactly matches the supplied OpenID. Confirm the request stays `pending`, the OCR recommendation is `likely_match`, and no badge is granted automatically.
5. Submit a screenshot with a clearly different UID. Confirm the request still stays `pending` and the OCR recommendation is `mismatch`; Admin must make the final decision.
6. Submit an image where the UID or rank is unreadable. Confirm the recommendation is `manual_review` and Admin can still view the evidence.
7. Try an invalid image, an image over 1.5 MB, an empty OpenID, an OpenID over 128 characters, and a second pending request. Confirm each is rejected safely.
8. Confirm leading zeroes in OpenID are preserved exactly.
9. Confirm only an Admin can stream evidence and the response has `Cache-Control: private, no-store`.
10. Approve a test request with a manually selected future expiry. Confirm the badge appears on Draft, Tier List, Combo, and Profile only while the expiry is in the future.
11. Reject another test request with a reason. Confirm the member can submit again and sees the rejection reason.
12. Revoke an approved test rank and change another test expiry. Confirm the badge disappears/updates everywhere and audit events are written.
13. Confirm Community lists, Combo metadata, and public profiles still load for anonymous and signed-in visitors; no Counter Pick badge is added.
14. Confirm existing scoreboard OCR quota behavior and match import remain unchanged.

## Shadow Mode policy

Gemini is OCR assistance only. It does not establish screenshot authenticity and never approves/rejects a request. All requests remain pending until an Admin reviews the actual private screenshot.

## Current rollout state

- Production database schema, RLS, least-privilege grants, and public RPCs are applied.
- The private R2 bucket exists in APAC; `r2.dev` is disabled and no custom domain is attached.
- `R2_RANK_EVIDENCE_BUCKET=rovlab-rank-evidence` is configured in Supabase and Vercel Production. Existing All Buckets credentials are reused; no additional token is needed.
- `rank-verification-submit` and `rank-verification-evidence` are deployed and active with JWT verification enabled.
- The Verified Rank member form and Admin review UI are included in the Production deployment.
- Submission requires the existing Supabase `GEMINI_API_KEY` secret used by the scoreboard OCR function; no separate key is required.

## Evidence retention

A retention period has not been selected yet. Do not add a bucket-wide expiry rule until the policy is decided, because approved evidence may need to remain available while a badge is active. Decide how long to retain rejected evidence and how long to retain approved evidence after expiry/revocation before enabling lifecycle cleanup.


## Verified Rank calibration gate (23 Nov 2026)

### Production verification snapshot
- Database migrations are present: `20261108092801` (`verified_rank_db`), `20261108092809` (`verified_rank_quota`), and `20261108092817` (`verified_rank_community_badges`).
- `rank-verification-submit` and `rank-verification-evidence` are ACTIVE with JWT verification enabled.
- The four request/event/quota tables have RLS enabled. Request and event data remain private; client roles have no direct table grants.
- Admin RPCs check `public.is_admin()`; quota RPCs are executable only by `service_role`.
- Production currently has 5 historical requests (3 approved, 1 rejected, 1 revoked). None contains `confidence_score` or `evidence_consistency_v1`; these records cannot calibrate the current score.
- No pending request was present at the time of this read-only check.

### Auto-approval remains disabled
The current score is a deterministic consistency heuristic (UID match 50 + rank match 35 + image-quality signal up to 15). It is not a probability, does not establish screenshot authenticity, and cannot detect a convincing edited screenshot. Keep every request in `pending` until an Admin reviews the private evidence.

Do not set a numeric threshold from the current five historical records: they predate the current score version and contain no score to compare with the Admin decision. Collect a labeled evaluation set from current-version requests, including genuine, edited, mismatched, cropped, and unreadable examples. Measure false acceptance separately from false rejection, then document the chosen threshold and its validation results before considering any automated decision.

The current Admin workflow remains the source of truth: inspect the private screenshot, verify the submitted OpenID and rank, set an expiry on approval, provide a reason on rejection, and retain the append-only event record. The submit Edge Function must never set request status to `approved`.

### Remaining operational policy
Evidence retention has not been configured. Do not enable a bucket-wide lifecycle rule until the retention period for rejected evidence and approved evidence after expiry/revocation is agreed. Keep the bucket private and continue using the Admin-only evidence streaming function.


### Deployment parity check
The Production `rank-verification-submit` Edge Function is currently ACTIVE at version 7 with JWT verification enabled, but its deployed source still uses prompt version `rank-uid-shadow-v2` and does not calculate or persist `confidence_score` / `confidence_type`. The Branch `1.1.3` source has the newer `rank-uid-shadow-v3` analysis and `evidence_consistency_v1` score. Preview shares the Production Supabase project, so its submissions currently call the Production v2 function rather than the Branch v3 source.

Do not treat a Preview submission as a v3 benchmark until the matching Edge Function is deliberately deployed to an isolated Supabase project or the Production deployment is explicitly authorized. No Edge Function deployment was performed as part of this Branch work.

## Auto-Approve Shadow Mode (Issue #507, 27 Nov 2026)

Shadow Mode only shows, on `/admin` → Verified Rank, whether each request *would* qualify for auto-approval, and compares that with the Admin's decisions. Requests stay `pending` and the Admin workflow is unchanged. The evaluator is a pure client-side function (`src/features/admin/rankShadow.ts`, criteria `shadow-v1`). It reads the `ai_result` already stored by `rank-verification-submit` and the rows already returned by `admin_list_rank_requests`, so it adds no Gemini call, query, write, migration, cron, queue or Edge Function deploy. Nothing is stored a second time: the verdict can be recomputed from the stored row at any time.

### Criteria `shadow-v1` (all required; the score alone never decides)
- `ai_result` exists. A Gemini failure always goes to manual review.
- `uid_readable = true` and `uid_match = true` (exact string comparison; leading zeros preserved).
- `rank_readable = true` and `rank_match = true`.
- `image_quality = clear`.
- `recommendation = likely_match`. In the current source this is set only when the UID and rank both match; `mismatch` means a readable value disagreed, and `manual_review` means something was unreadable.
- No request from a different account in the loaded list uses the same OpenID. This is a page-level signal only: cross-account ownership is enforced by the database when the Admin approves (`profiles_verified_openid_key`, `OPENID_CONFLICT`, `OPENID_TAKEN`).

`confidence_score` (`evidence_consistency_v1`) is calculated by our own code (UID 50 + rank 35 + image quality 15). It is not a confidence returned by the model, and 100/100 does not show that a screenshot is unedited.

### Backtest on stored requests (read-only aggregate, 27 Nov 2026)
- 11 requests in total: 5 approved, 5 rejected, 1 revoked, 0 pending.
- Shadow-eligible and approved: 3. Eligible but rejected (false positive): 0. Not eligible but approved (false negative, safe): 2 (one unreadable UID, one older-prompt rank mismatch). Not eligible and rejected: 5. The revoked request was not eligible.
- One OpenID appears on requests from more than one account. All of those requests were rejected or revoked, which supports keeping the shared-OpenID condition.
- This sample is far too small to justify turning auto-approval on.

### Before any real auto-approval (requires explicit owner approval)
1. Collect enough current-version decisions to measure the false-positive rate, including edited, cropped and mismatched examples, and review them with the Admin.
2. Approve only through the same atomic path as an Admin: a row lock (`for update`), a `status = 'pending'` guard, and the OpenID uniqueness checks. That way the two cannot race or approve twice.
3. Add a distinct audit actor and action (for example `auto_approve` with `criteria_version` and the passed checks in `meta`) so automated approvals are separable from Admin approvals. This needs a migration, because `rank_verification_events.action` has a CHECK list.
4. Check cross-account OpenID ownership server-side (not only within the loaded page), keep Admin Review as the fallback for anything not eligible, and agree on a rollback switch before enabling it in Production.
