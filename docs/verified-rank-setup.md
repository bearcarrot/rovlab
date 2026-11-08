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
