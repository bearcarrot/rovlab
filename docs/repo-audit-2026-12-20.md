# RoV LAB repository audit — 2026-12-20

## Scope and method

- Repository: `bearcarrot/rovlab`, private repository.
- Baseline: `main` at `a2f6f563ba9f6204a773b6b51306c56eef6e0305` (1.8.0).
- A separate review branch, `audit/2026-12-20`, was created. No production deployment, Supabase migration, production data mutation, or merge was performed.
- Reviewed repository tree (1,060 tracked blobs), package/CI configuration, Design.md, architecture/security notes, app routing/shell/navigation, auth context, Vercel API handlers, R2 upload validation, Cloudflare request proxy, Find Your Friend UI/service and its database migrations/tests.
- This is a source review, not a live penetration test. The linked Supabase project, deployed Worker secrets/configuration, live RLS state, browser rendering, and device-level accessibility were not queried or exercised.

## Baseline health

- Latest main CI run observed: `50636391480`, commit `a2f6f563...`, completed successfully on 2026-12-20 14:19 UTC.
- The current CI workflow requires TypeScript typecheck, Node tests, Python replay benchmark tests, and Vite build. This supersedes the November security audit note that described typecheck as non-blocking.
- Local test commands were not run in this review environment; do not interpret the main-branch CI result as validation of the audit branch.

## Findings — prioritize by risk

### High — Find Your Friend discoverability is enabled by default without an explicit opt-in step

Files: `supabase/migrations/20261218024142_friend_discovery_default_opt_out.sql`, `src/pages/FindFriend.tsx`.

Despite the migration filename, the migration sets `friend_preferences.is_discoverable` default to `true` and backfills existing active profiles with a non-empty display name to `true`. This means eligible existing users can become discoverable without visiting the feature or explicitly enabling it. The initial schema migration used `false`, but the later migration reverses that default. The app should make this status conspicuous and provide an easy off switch; source inspection did not establish that all affected users were notified or asked for consent.

Recommended remediation: decide the product consent model explicitly. Privacy-first option: default new users to false and remove the automatic backfill; for existing backfilled users, consider a one-time confirmation before exposing them, or keep them hidden until they visit Preferences and enable discovery. If discoverable-by-default is intentional, require clear advance notice, a visible status, and a one-tap disable path before users are exposed. Do not change production data or migration history without a reviewed rollout plan.

### Medium — SVG upload validation is a regex blocklist, not sanitization

Files: `api/_upload/core.ts`, `api/upload.ts`.

The admin catalog upload accepts SVG after checking a small set of dangerous strings (`<script`, event attributes, `javascript:`, `foreignObject`, etc.). Regex checks are not a complete SVG/XML sanitizer and can miss parser edge cases, external references, namespace tricks, or active content. Uploaded SVGs are then served from the public asset origin. This path is Admin-only, so the threat model is narrower than an unrestricted member upload, but an admin account compromise or unsafe catalog asset can still publish active SVG content.

Recommended remediation:
1. Prefer raster-only uploads for catalog assets where practical.
2. Otherwise sanitize with a maintained SVG sanitizer using a strict element/attribute allowlist, reject external references and unsafe URL-bearing attributes, and validate after parsing.
3. Add adversarial fixtures and browser-based tests; review existing uploaded SVG objects before broadening upload access.

### Verified — Guide-cover quota is already implemented

The initial draft carried forward a November finding, but source inspection of `api/guide-upload.ts`, `api/_upload/guide.ts`, `tests/uploads/guide.test.ts` and migration `20261202120000_guide_upload_quota.sql` confirms the control is present: 10 per member per Bangkok day and 200 globally, atomically enforced before R2 writes, with fail-closed behavior and tests. This is not an open finding and should be removed from remediation tracking.

### Medium — unbounded JSON body parsing before decoded-size checks

Files: `supabase/functions/avatar/index.ts`, `supabase/functions/rank-verification-submit/index.ts`, `supabase/functions/scoreboard-ocr/index.ts`.

These handlers parse JSON (including base64 image strings) before applying decoded image/count limits. The limits prevent oversized content from reaching Gemini or R2, but they do not bound the memory and CPU required to parse an arbitrarily large incoming JSON body. The platform may impose an upstream cap; that was not verified in this source-only pass.

Recommended remediation: enforce a small request-body byte limit before `request.json()` by reading a bounded stream (reject once the byte budget is exceeded), then parse the bounded bytes. Keep decoded image limits as a second independent validation layer. Add tests for oversized Content-Length and chunked bodies without Content-Length.

### Medium — security audit document is stale

File: `docs/security-audit-2026-11.md`.

The prior report records CI typecheck as `continue-on-error`; current `.github/workflows/ci.yml` runs `npm run typecheck` as a required step. The old report is useful historical context but should not be treated as the current control inventory.

Recommended remediation: maintain dated audit snapshots, update current controls when CI/security workflows change, and distinguish repository controls from settings that require live Supabase/Cloudflare verification.

### Medium — Design.md drifted from the shipped application

File: `docs/Design.md`.

The document header still referenced a 2026-11-27 snapshot and an older slogan. The route inventory did not include Find Your Friend, although `src/App.tsx` registers it and navigation exposes it. The Find Your Friend page has its own interaction model (Discover / Matches / Preferences, swipe + buttons, mutual-match contact reveal, cover/avatar presentation) that was not documented as a first-class design pattern.

Remediation in this branch: refreshed the document snapshot and product description, added the missing routes and documented the Find Your Friend interaction/privacy patterns. A full visual audit of every route remains outstanding.

### Low — duplicated public-read proxy implementations need continued parity checks

Files: `api/sb.ts`, `cloudflare/request-proxy/src/query.ts`, `cloudflare/request-proxy/src/index.ts`.

The Vercel fallback contains an inlined copy of the PostgREST query validator while the Worker imports the shared validator. Existing tests are intended to keep the copy aligned. This is a known maintenance risk: security fixes to query parsing can be applied to one path and missed in the other.

Recommended remediation: keep the parity test mandatory, add malicious query fixtures to both implementations, and consider a shared build-compatible module if the Vercel Edge bundler permits it.

## Positive controls observed

- Supabase tables for Find Your Friend have RLS enabled and direct client table grants revoked; narrow RPCs are used for private reads and writes.
- Candidate queries exclude prior passes/swipes, blocked pairs, inactive profiles and existing matches. **Correction:** migration `20261218024142_friend_discovery_default_opt_out.sql` actually sets `is_discoverable` default to `true` and backfills existing active profiles with a display name. Existing explicit preference rows are preserved. This is discoverable-by-default, not opt-in; assess consent and onboarding before broad rollout.
- Game name/contact links are returned by the Match RPC, not the candidate RPC; this aligns with the mutual-match disclosure requirement.
- Friend swipe writes use an advisory lock and a 120-actions-per-24-hour server-side limit.
- Vercel upload authorization calls `is_admin()` using the caller's own bearer token; object keys are generated server-side and announcement deletion is restricted to the expected owned URL shape.
- Public Supabase proxy tables are allowlisted, read queries are constrained, response sizes/queries have explicit limits, and the Worker distinguishes public anonymous cacheable reads from authenticated pass-through responses.
- Security workflow runs dependency audit and full-history Gitleaks scans; CI uses `npm ci`.

## UX/UI review — initial pass

### Working well
- Shared AppShell, one navigation source for desktop/mobile drawer, route-level lazy loading, and a stable shell while pages load.
- Error boundary and Suspense fallback are centralized.
- Theme tokens, visible focus styling, reduced-motion preference synchronization, mobile-first touch-size rules, and common empty/error/loading patterns are documented.
- Find Your Friend uses a clear three-mode structure, has swipe plus explicit Like/Pass controls, and explains that compatibility is not a skill rating.

### Review opportunities
1. Run a route-by-route visual pass at 375px, tablet/iPad and desktop in both light/dark themes; static source inspection cannot establish actual clipping, contrast or visual hierarchy.
2. Audit every interactive card for keyboard access, screen-reader labels, focus order, disabled/pending states, and 44px touch targets.
3. Check all async surfaces for distinct loading, empty, recoverable error and success states; avoid presenting network failures as empty results.
4. Check forms for persistent labels (not placeholder-only), inline validation, clear save/cancel feedback and unsaved-change handling.
5. Review swipe discoverability and accessibility: gesture must remain optional and equivalent buttons must remain visible and operable.
6. Review tab behavior on mobile for scroll position, selected-state clarity and whether unrelated panels are fully hidden.
8. Check long English labels, dynamic counts and profile-cover crops at narrow widths; test reduced motion and keyboard-only flows.

## Next audit passes

- [ ] Complete all `src/pages/*` route reviews and map each route to Design.md patterns.
- [ ] Inspect shared UI primitives and feature-specific interaction states.
- [x] Initial pass over all 20 `api/*` endpoints and 27 `supabase/functions/*` source files for auth, ownership, quotas, CORS, input validation, timeouts and error leakage; continue deeper line-by-line verification and adversarial tests.
- [ ] Review all RLS policies, SECURITY DEFINER functions, grants, triggers and migration ordering; compare source migrations with live Supabase Advisor output.
- [ ] Review Worker cache keys, purge tags, TTLs, origin handling, cache poisoning variants and request budgets.
- [ ] Run typecheck, full Node tests, Python tests, Vite build and dependency audit on the review branch.
- [ ] Verify iPhone Safari and iPad layouts, light/dark themes, keyboard navigation and reduced motion.
- [ ] Update findings with confirmed severity, exact file/line references, reproduction steps and test evidence.

## Safety boundary

Do not apply migrations, change production Supabase settings, deploy Workers, modify production data, or merge this audit branch without a separate explicit go-ahead after review.
