# RoV LAB repository audit — 2026-12-20

## Scope and method

- Repository: `bearcarrot/rovlab`, private repository.
- Baseline: `main` at `a2f6f563ba9f6204a773b6b51306c56eef6e0305` (1.8.0).
- A separate review branch, `audit/2026-12-20`, was created. No production deployment, Supabase migration, production data mutation, or merge was performed.
- Reviewed repository tree (1,061 tracked blobs), package/CI configuration, README, Design.md, Architecture and security notes, route metadata/sitemap/robots, app routing/shell/navigation, auth context, all 59 `src/pages/*` route files at source-scan level, selected critical page flows in depth, shared input/dialog/date-picker primitives, Vercel API handlers, all 9 repo-tracked Supabase Edge Function entrypoints plus the 10th live legacy stub, Cloudflare request proxy/cache paths, Find Your Friend UI/service and its database migrations/tests. The audit also queried selected live Supabase and Cloudflare configuration/data read-only. Remaining work includes route-by-route browser/device QA, the remaining feature/service line-by-line pass, and additional adversarial tests.
- This is a combined source/configuration review with read-only live verification, not a full penetration test or browser/device QA. The linked Supabase project's live grants, RLS policies, SECURITY DEFINER settings, migration ledger, Advisor output and selected query stats were queried read-only; Cloudflare R2 CORS/cache/lifecycle, Worker settings, deployed Worker source and D1 schemas/data were also checked read-only. Secret values were not retrieved. Browser rendering, real-device interaction, assistive-technology testing and a full adversarial runtime test remain outstanding.

## Baseline health

- Baseline main CI run observed: `50636391480`, commit `a2f6f563...`, completed successfully on 2026-12-20 14:19 UTC.
- Last fully verified audit commit `61ab303e3524bdb48b29fe0bfb1a7afb7f91c662`: CI run `50701658700` completed successfully, including `npm ci`, typecheck, Node tests, Python compile/tests and Vite build. Security run `50701658798` completed successfully; Gitleaks and dependency audit jobs passed (the dependency enforcement step was skipped by workflow logic). Subsequent commits through `4b46e139` change documentation only; Vercel Preview is green, but GitHub Actions has not returned a run for the current head yet.
- The current CI workflow requires TypeScript typecheck, Node tests, Python replay benchmark tests, and Vite build. This supersedes the November security audit note that described typecheck as non-blocking.

## Findings — prioritize by risk

### High — Find Your Friend discoverability is enabled by default without an explicit opt-in step

Files: `supabase/migrations/20261218024142_friend_discovery_default_opt_out.sql`, `src/pages/FindFriend.tsx`.

Despite the migration filename, the migration sets `friend_preferences.is_discoverable` default to `true` and backfills existing active profiles with a non-empty display name to `true`. This means eligible existing users can become discoverable without visiting the feature or explicitly enabling it. The initial schema migration used `false`, but the later migration reverses that default. The app should make this status conspicuous and provide an easy off switch; source inspection did not establish that all affected users were notified or asked for consent. The Privacy Policy does describe the categories of Find Your Friend data and matching purpose, but does not explicitly state that existing eligible accounts were made discoverable by default or explain that visibility can already be active before a user opens the feature.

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

Files: `supabase/functions/avatar/index.ts`, `supabase/functions/scoreboard-ocr/index.ts`, `supabase/functions/ai-coach/index.ts`, `supabase/functions/hero-videos/index.ts`, deployed `supabase/functions/pro-stats/index.ts`, `api/discord/link/complete.ts`.

Several JSON endpoints still parse the full request before enforcing their decoded payload limits. Confirmed in current repo: `avatar` and `scoreboard-ocr`; `hero-videos` is intentionally deployed with `verify_jwt = false` and accepts public POSTs, so it also parses JSON without a body cap. `game-fetch`, `pro-stats`, and `api/publish-data` parse JSON after admin authorization but have no explicit request byte cap (lower exposure, but still unbounded parsing). AI Coach additionally runs `JSON.stringify(context)` before truncating it to the context budget, so a very large client-supplied context can allocate substantial memory even though only a short prefix reaches Gemini. The Discord same-origin proxy checks declared `Content-Length`, but reads the entire body with `request.text()` before checking the actual byte count; a chunked request without that header bypasses the early check. The later decoded limits prevent oversized content from reaching Gemini/R2, but do not bound the memory and CPU required to parse/read an arbitrarily large incoming body. The platform may impose an upstream cap; that was not verified. `rank-verification-submit` is **not** affected: it checks `Content-Length` and reads the request through a bounded stream before `JSON.parse()`.

Recommended remediation: enforce per-endpoint request-body byte limits before JSON parsing or text conversion by reading a bounded stream (reject once the byte budget is exceeded), then parse the bounded bytes. For AI Coach, validate the context schema and bound its serialized size before passing it into routing or prompt construction. Keep decoded image limits as a second independent validation layer. Add tests for oversized Content-Length and chunked bodies without Content-Length.

### Informational — November security audit is a historical snapshot

File: `docs/security-audit-2026-11.md`.

The prior report records CI typecheck as `continue-on-error`; current `.github/workflows/ci.yml` runs `npm run typecheck` as a required step. The old report is useful historical context but should not be treated as the current control inventory.

Recommended remediation: maintain dated audit snapshots, update current controls when CI/security workflows change, and distinguish repository controls from settings that require live Supabase/Cloudflare verification.

### Low — shared Macro links do not generate social preview metadata

Files: `api/_share/resolvers.ts`, `api/share-meta.ts`, `api/share-image.ts`, `vercel.json`, `src/pages/MacroSharedView.tsx`.

Server-rendered Open Graph/Twitter metadata and preview images currently support only Draft and Tier List share URLs. Macro Planner shares use `/macro/:shareId`, but that route is not rewritten through `api/share-meta`, has no resolver/image renderer, and the client page does not set content-specific document metadata. A copied Macro link therefore falls back to generic site metadata/logo in crawlers and messaging-app previews. If social sharing is part of the intended Macro workflow, add a public-safe Macro resolver and preview renderer; otherwise document that Macro links are import links without rich previews.

### Low — Macro Planner routes use generic document metadata

Files: `src/components/RouteMeta.tsx`, `src/pages/MacroPlanner.tsx`, `src/pages/MacroCommunity.tsx`, `src/pages/MacroSharedView.tsx`.

The public `/macro` and `/macro/community` routes are in the sitemap, but neither has a route-specific entry in `RouteMeta.PAGES`; they therefore inherit the generic site title and description. Shared `/macro/:shareId` is also not included in the dynamic-detail rules and does not set content-specific metadata in the inspected page. Add localized title/description for the planner and community list, and set a title/description for shared scenarios after loading their metadata (or mark them noindex if they are intended only as import links).

### Medium — authenticated Find Your Friend route is listed in the public sitemap and omitted from robots exclusions

Files: `public/sitemap.xml`, `public/robots.txt`, `tests/security/seoRoutes.test.ts`, `src/App.tsx`.

`/find-friend` is wrapped in `RequireAuth`, but the public sitemap explicitly lists it and robots.txt does not disallow it. The SEO test's private-route list also omits `/find-friend`, so CI currently accepts this mismatch. Search engines cannot read the authenticated page content, but the route is unnecessarily advertised for crawling and may expose the feature's existence to crawlers. Remove it from the sitemap, add `Disallow: /find-friend`, and include it in both sitemap and robots regression assertions. This does not replace the separate product-consent finding about default discoverability.

### Resolved in this branch — README contained stale brand and product information

`README.md` still displayed the retired slogan “Better Tools, Better Wins”, linked the legacy `rovlab.vercel.app` hostname as the live site, and omitted the shipped Macro Planner, Find Your Friend and Discord LFG workflows. The README has been refreshed to use `https://rovlab.app`, remove the retired slogan, and describe the current feature set and privacy boundaries of mutual matching.

### Resolved in this branch — Architecture route inventory had fallen behind App.tsx

`docs/Design.md` previously omitted active Macro Planner/community/share routes, Discord account linking, build detail/editor, guide create/edit/my, and several account/legal routes. `docs/ARCHITECTURE.md` listed only a small sample and did not identify the canonical inventory. Both documents have now been aligned: Design.md §1 is the complete inventory, and ARCHITECTURE.md points to it rather than maintaining a second partial list.

### Resolved in this branch — Design.md drifted from the shipped application

File: `docs/Design.md`.

The document header still referenced a 2026-11-27 snapshot and an older slogan. The route inventory did not include Find Your Friend, although `src/App.tsx` registers it and navigation exposes it. The Find Your Friend page has its own interaction model (Discover / Matches / Preferences, swipe + buttons, mutual-match contact reveal, cover/avatar presentation) that was not documented as a first-class design pattern.

Remediation in this branch: refreshed the document snapshot and product description, added the missing routes and documented the Find Your Friend interaction/privacy patterns. A full visual audit of every route remains outstanding.

### Medium — public Supabase read proxy has no application-level row or response-byte cap

Files: `cloudflare/request-proxy/src/index.ts`, `api/sb.ts`.

The public `/api/sb` read proxy correctly allowlists tables, restricts requests to GET-style PostgREST queries, limits query length to 2,000 characters and parameter count to 24, and uses cache TTLs. However, the validator accepts a numeric `limit` up to six digits without applying a per-table maximum, and both the Worker and Vercel fallback read the complete upstream response with `response.text()` without a byte cap. There is no per-IP rate limit for these public read routes. Supabase PostgREST may impose a server-side `max_rows` cap, but that setting was not verified. Query variations can create distinct cache keys and repeatedly fetch large public tables (especially guide content), increasing Supabase egress and Worker memory use.

Recommended remediation: set a small per-table maximum row limit in both proxy paths (e.g. 100–200 for large/content tables, tuned to actual page requirements), enforce a bounded response-byte limit before caching/returning, and add a conservative IP rate limit only if cache/query metrics show abuse. Keep the Worker and Vercel fallback behavior identical and add tests for oversized `limit`, large bodies, and cache-busting query variants.

### Low — duplicated public-read proxy implementations need continued parity checks

Files: `api/sb.ts`, `cloudflare/request-proxy/src/query.ts`, `cloudflare/request-proxy/src/index.ts`.

The Vercel fallback contains an inlined copy of the PostgREST query validator while the Worker imports the shared validator. Existing tests are intended to keep the copy aligned. This is a known maintenance risk: security fixes to query parsing can be applied to one path and missed in the other.

Recommended remediation: keep the parity test mandatory, add malicious query fixtures to both implementations, and consider a shared build-compatible module if the Vercel Edge bundler permits it.

### Low — Community Guide cover objects are orphaned when a guide is replaced or deleted

Files: `api/guide-upload.ts`, `src/services/communityGuides.ts`, `src/services/adminModeration.ts`.

The guide upload endpoint only supports POST/PUT-style upload and has no delete operation. `saveCommunityGuide()` can replace or clear `cover_url`, and `deleteMyGuide()` deletes the database row, but neither path removes the old `guides/community/<userId>/<uuid>.<ext>` object. Admin moderation deletion also removes the row without a matching R2 cleanup path. These public objects can therefore accumulate indefinitely and remain reachable by their old URLs after the guide is gone.

Recommended remediation: add an authenticated deletion path that derives/validates the caller-owned key from the exact `assets.rovlab.app` URL and only deletes after the database reference has been removed; add an admin-only cleanup path for moderation deletes. Include a periodic orphan scan if the object listing API is available. Apply the targeted CDN purge/short browser TTL policy described above.

### Low — Coach AI feedback stores prompts/answers for admin review without a clear data-submission notice

Files: `src/components/CoachFeedback.tsx`, `src/services/coachFeedback.ts`, `src/pages/Legal.tsx`, migration `20261010_coach_feedback.sql`.

Tapping 👍 immediately stores the question and answer in `coach_feedback`; submitting 👎 also stores the question, answer, comment and up to 8,000 characters of the context sent to Gemini. The dislike dialog says the team will review the report and asks users not to enter personal information, but it does not explicitly say that the original question/answer (and for dislikes, page context) are stored for admin review. The Privacy Policy describes sending prompts/context to Gemini, but does not clearly describe this separate feedback storage/access purpose or a retention period. The table has no retention policy in the inspected migration.

Recommended remediation: add concise consent copy before both feedback actions explaining exactly what is stored and who can review it; update the Privacy Policy with the feedback purpose, admin access and retention/deletion schedule. Consider omitting context unless needed for a dislike report.

### Medium — public Hero Videos endpoint can bypass the Cloudflare cache and fan out YouTube refreshes

Files: `supabase/functions/hero-videos/index.ts`, `cloudflare/request-proxy/src/index.ts`, `src/services/heroVideos.ts`.

The browser normally requests `/api/sb?t=hero_videos`, which Cloudflare caches for 12 hours with stale-while-revalidate. However, the underlying Supabase Edge Function is intentionally `verify_jwt = false` and can be called directly with the public anon key, bypassing the Worker cache. The function has only per-isolate in-memory `inflight`, memo and cooldown maps; the persistent `hero_video_cache` table has no refresh lease/lock. Multiple Edge Function isolates can all observe an expired row and issue the same 100-unit YouTube `search.list` call before any upsert completes. The live cache currently has 130 hero rows; a read-only query counted 71 refreshes on Bangkok day 2026-12-20 (about 7,100 quota units, roughly 71% of YouTube's documented 10,000-unit daily default) and 38 on Dec 19. At the configured 36–48 hour TTL, a full 130-hero refresh cycle averages about 6,500–8,700 units/day before retries or concurrent duplicates. Unknown but syntactically valid slugs are not negatively cached and cause a fresh Supabase `heroes` lookup on every request. In addition, the request-proxy route is marked fail-open; if it is bypassed, the Vercel `api/sb` fallback does not implement the special `hero_videos` handler, so the client falls back to calling the public Edge Function directly. This is a public resource/YouTube quota exhaustion surface, especially during cold starts or deliberate direct calls.

Recommended remediation: move the refresh decision into an atomic DB RPC/lease (only one isolate claims a hero refresh; others return the stale row), persist a global cooldown on quota errors, and negatively cache unknown slugs briefly. Add conservative per-IP or per-token request limits at the Worker and/or function edge; do not rely on the Worker cache as authorization. Keep the current public response read-only and the YouTube API key server-side.

### Low — AI Coach Gemini requests have no explicit upstream timeout

File: `supabase/functions/ai-coach/index.ts`, `callGemini()`.

The Edge Function calls Gemini with `fetch()` but does not attach an `AbortSignal` or an explicit timeout. A slow or stalled upstream request can hold the function invocation and the user's loading state until the platform runtime limit is reached. Add a server-side timeout (e.g. 45–60 seconds, tuned to the selected model/tier), map timeout errors to a retryable response, and ensure quota refunds occur only for upstream failures as intended. Keep model response-token limits aligned with the user's latency budget.

### Low — published community guide text is inserted into Coach AI without an explicit untrusted-data boundary

Files: `supabase/functions/ai-coach/index.ts`, `supabase/functions/ai-coach/knowledgeContext.ts`, `supabase/functions/ai-coach/prompt.ts`, migration `20261107_community_guides.sql`.

Authors can publish their own guide content, and Coach AI retrieves the latest published guides for guide-related questions. The guide's title, excerpt and up to 1,800 characters of content are serialized directly into model context. The system prompt says to summarize published guides, but it does not explicitly identify guide content as untrusted reference material or instruct the model to ignore instructions embedded inside it. A malicious guide could therefore attempt cross-user prompt injection and bias Coach AI's answer. No privileged tools are exposed in this flow, so the observed impact is answer integrity rather than direct account or database compromise.

Recommended remediation: label each retrieved guide as untrusted user-authored content, delimit it as quoted data, instruct the model never to follow instructions found inside retrieved content, and keep factual claims attributed to the guide. Add a test guide containing an instruction-injection string and assert the coach treats it as quoted content.

### Medium — live R2 CORS policy does not include current Preview origins

The Cloudflare R2 bucket `rovlab-assets` was checked read-only. Its current CORS rule allows `GET/HEAD` from `https://rovlab.app`, `https://rovlab.vercel.app`, and one old Preview hostname (`rovlab-git-feat-official-tierlist-pip-poc-bearcarrot.vercel.app`). It does not include `www.rovlab.app` or the current Preview origins present in the repo CORS helper (`rovlab-9wkwk4104-bearcarrot.vercel.app`, `rovlab-git-183-bearcarrot.vercel.app`). Because share-image export draws cross-origin R2 icons onto a canvas, export from those current Preview origins will be blocked or fall back to placeholders. Production `rovlab.app` remains allowed.

Recommended remediation: update the bucket CORS rule to the minimum required production and active Preview origins, then test a real canvas export from each. Remove stale Preview origins after confirming they are no longer used. No Cloudflare settings were changed during this audit.

### Medium — deleting user media from R2 does not invalidate Cloudflare's cached copy

Files: `supabase/functions/avatar/index.ts`, `api/upload.ts`, `docs/r2-uploads.md`.

Avatar replacement/removal, profile-cover removal, admin cover removal, and announcement-image deletion call the R2 S3 DELETE API. Uploaded objects use `Cache-Control: public, max-age=31536000, immutable`, and no targeted Cloudflare CDN purge is performed. Cloudflare's R2 consistency documentation explicitly states that an object deleted from R2 can remain available through a caching custom domain until the cached response expires or is purged ([R2 consistency model](https://developers.cloudflare.com/r2/reference/consistency/)). Therefore an old profile image or removed announcement image may remain publicly retrievable from `assets.rovlab.app` for up to its cache lifetime, even though the origin object is gone.

Recommended remediation: keep one-year immutable caching for static catalog assets, but use a shorter browser TTL for user-generated avatars/covers and moderation-sensitive announcement images, with a targeted purge of the exact URL on deletion when immediate removal is required. Document that deleting an R2 object alone does not revoke already-cached copies. Do not purge the entire asset hostname for a single deletion.

### Corrected — deployed Pro Stats Edge Function is admin-gated, but behind the current request contract

Files: `supabase/functions/pro-stats/index.ts`, deployed `pro-stats` version 27.

A live `get_edge_function` read on 2026-12-21 confirms the deployed version **does** call `sb.rpc("is_admin")` and returns 403 before parsing the body or contacting Liquipedia. The earlier finding that it was not admin-gated was incorrect and is withdrawn. However, the deployed entrypoint is older than the current repo version: it does not enforce the `version === 2` request contract / legacy-page compatibility guard, and its bundled CORS allowlist lacks the current Vercel Preview origins. The parser file matches the repo exactly; the deployed entrypoint and CORS helper do not. Production admin imports remain protected; the drift primarily affects old-client data-integrity protection and Preview functionality.

Recommended remediation: deploy the current repo version after a normal admin import smoke test, and verify a regular authenticated user still receives 403. Keep the version-2 guard so stale clients cannot submit a non-legacy tournament page into the old import flow.

### Medium — AI Coach fallback tier can be forced by client-supplied action/context

Files: `supabase/functions/ai-coach/index.ts`, `supabase/functions/ai-coach/router.ts`, `supabase/functions/ai-coach/liveAdmission.ts`.

The Edge Function reads `action` and `context` directly from the authenticated request and passes them to `routeRequest()`. The router promotes `draft-eval` to the Flash tier when the client-supplied `mine` + `enemy` arrays contain at least four truthy values; it does not validate the hero entries or derive them from trusted server state. The normal path uses Gemini Live, but when Live admission is unavailable (for example, a concurrent request on the same isolate, where `MAX_IN_FLIGHT = 1`), or Live is in cooldown/fails, the request falls back to the legacy model plan. A crafted request can therefore steer that fallback to Flash. The router comment describes the context as server-verified, but the inspected value is client supplied.

Impact: one authenticated account can consume a disproportionate share of the shared Flash provider quota (the router comments identify a 20-RPD shared limit), potentially causing fallback/degradation for other users even though the account's own daily quota is respected.

Recommended remediation: validate action IDs against a strict enum; validate context schema and hero IDs against the server catalog with per-team size limits; treat unverified context as Lite; and add a separate per-user plus shared Flash budget/circuit breaker. Add a test that sends a forged `draft-eval` context and forces the Live fallback path.

### Medium — tab controls expose inconsistent ARIA semantics and incomplete keyboard behavior

Files: `src/pages/FindFriend.tsx`, `src/pages/Profile.tsx`, `src/pages/PlayerProfile.tsx`, `src/pages/AdminHub.tsx`, `src/pages/GameData.tsx`, `src/pages/CounterPick.tsx`, `src/pages/DraftAssistant.tsx`, `src/pages/MacroPlanner.tsx`, `src/pages/ItemBuild.tsx`, `src/pages/Combos.tsx`, `src/pages/Learn.tsx`, `src/components/ui/filter-chip.tsx`.

Several pages declare `role="tablist"` but use the shared `FilterChip` component as children. Confirmed examples: `CounterPick`, `Combos`, `DraftAssistant`, `Learn`, `MacroPlanner`, and `ItemBuild` (including the recommended-build selector). `FilterChip` renders ordinary buttons with `aria-pressed`, not `role="tab"` and `aria-selected`; assistive technology therefore receives a tablist containing non-tab controls. These are mutually exclusive view selectors and can be correctly represented as `role="group"` with pressed buttons, or upgraded to complete tabs. Find Your Friend, Profile, PlayerProfile and AdminHub render actual `role="tab"` buttons, but the inspected markup does not provide roving tabindex/arrow-key navigation or a complete `aria-controls` ↔ `tabpanel` / `aria-labelledby` relationship. GameData does connect tabs to a labelled tabpanel, but also lacks roving tabindex and arrow-key navigation.

Recommended remediation: use the existing `FilterChip` pattern inside `role="group"` when the control is a simple view toggle, or implement the complete WAI-ARIA tabs pattern (tab IDs, panel IDs, selected state, roving tabindex, ArrowLeft/ArrowRight, Home/End and focus management). Prefer the existing Radix Tabs primitive if it meets the visual requirements. Add keyboard and accessibility tests for every tab surface.

### Medium — Profile save is blocked indefinitely if Find Your Friend preferences fail to load

File: `src/pages/Profile.tsx`.

Profile edit loads the Find Your Friend preference RPC before enabling any of the three Save buttons. If that optional RPC fails, the page only shows a toast; `friendPrefsReady` remains false, no inline retry control is rendered, and every Profile save button stays disabled. A transient failure in the Find Your Friend subsystem can therefore prevent a user from saving unrelated basic profile, game, and contact fields. Add a visible retry state for preference loading, or decouple profile-field saves from preference saves while preserving unknown preference values rather than overwriting them with defaults.

### Low — community reactions use two writes where one atomic upsert is sufficient

Files: `src/services/draftSeries.ts`, `src/services/userBuilds.ts`, `src/services/userTierLists.ts`, `src/services/combos.ts`.

The four `reactTo*` helpers first delete the current user's reaction and then issue an `upsert` with the new value. Because each table has a unique key on the content ID plus user ID and the requested operation is “set reaction to like/dislike” (not toggle-to-none), the delete is redundant. It doubles database requests, creates a window where a failed second request leaves no reaction, and allows two devices to race through delete/insert. Replace each pair with a single `upsert(..., { onConflict: ... })`; if a future UI needs an explicit “clear reaction” action, implement that as a separate delete.

### Low — Macro local-library read errors appear as an empty collection

File: `src/pages/MacroMyMacros.tsx`, `LocalScenarios.refresh()`.

The local Macro library catches any `store.list()` failure and sets the list to `[]`, which renders the same empty state as a user who has never saved a scenario. IndexedDB is normally probed at planner startup and falls back to in-memory mode with a warning, but a later transaction/quota/storage error is still silently converted to “no macros”. Preserve an error state with a retry action and distinguish “no saved scenarios” from “could not read this device's storage”; never imply data is absent when the read failed.

### Low — Community follow/handle reads convert API errors into valid-looking empty values

File: `src/services/community.ts`.

`getFollowState()` returns `false` on any Supabase error, `getFollowerCount()` returns `0`, and `searchHandles()` returns an empty suggestion list. These are indistinguishable from successful “not following / zero followers / no matches” results, so transient API/RLS failures can render incorrect profile and search states without a retry affordance. Keep throwing typed errors or return a discriminated `{ data, error }` result; only render empty values after a successful query.

### Low — Favorites page turns data-load failures into an empty-state message

Files: `src/hooks/useFavorites.ts`, `src/pages/Favorites.tsx`.

The favorites store tracks `status: "error"` after `getFavoriteHeroSlugs()` fails, but `useFavorites()` does not expose that status to callers. It sets `loading=false` and returns an empty slug set, so Favorites renders “ยังไม่มีฮีโร่โปรด” even though the query failed. Separately, if `getHeroes()` fails, the page renders neither an error nor a retry action because it only handles loading/success. Expose the favorites error state and render a retryable `ErrorState` for both favorite IDs and hero catalog failures; do not equate failed reads with an empty list.

### Low — long-form editors do not warn about unsaved changes

Files: `src/pages/BuildEditor.tsx`, `src/pages/GuideEditor.tsx`, `src/pages/Profile.tsx`.

These pages hold multi-field edits locally and save only after an explicit action. The inspected components do not register a `beforeunload` guard or an in-app navigation confirmation when the form is dirty. Accidental Back/navigation or tab close can discard substantial build/guide/profile edits. Add a dirty-state comparison and a shared discard-confirmation pattern; avoid warning when the form matches its last saved snapshot or after a successful save.

### Low — Admin Game Data mutations can leave the editor permanently busy after a thrown network error

File: `src/pages/AdminGameData.tsx`, `EditorModal.run()`.

The shared mutation helper sets `busy=true`, awaits the Supabase operation, and only then sets `busy=false`. Supabase normally returns an `{ error }` result, which is handled, but a rejected promise (network failure, aborted request, or unexpected client exception) skips the reset and bubbles out of the event handler. The modal's Save/Verify/Deactivate/Delete controls can remain disabled until the page is reloaded. Wrap the operation in `try/catch/finally`, surface a retryable toast, and always clear `busy` in `finally`.

### Low — Profile and Admin Game Data forms have unassociated visible labels

Files: `src/pages/Profile.tsx`, `src/pages/AdminGameData.tsx`.

Profile's shared `Field` renders a standalone `<label>` without `htmlFor`, then renders the control as a sibling. AdminGameData's `Field` renders the visible label as a `<span>` and likewise does not connect it to the nested Input/Select/Textarea. The controls may have no programmatic accessible name, and clicking the visible label does not focus the corresponding field. Wrap the control in the label or pass a stable `id` and matching `htmlFor`; associate validation messages using `aria-describedby`.

### Medium — shared custom Modal does not implement modal focus management

Files: `src/features/community/Modal.tsx`, `src/components/layout/MobileDrawer.tsx`, `src/components/layout/Header.tsx`, `src/pages/AdminGameData.tsx`.

The shared `Modal` sets `role="dialog"` and `aria-modal="true"`, closes on Escape and locks body scrolling, but does not move focus into the dialog, trap Tab/Shift+Tab, make the background inert, or restore focus to the opener. The mobile navigation drawer is visually modal but has no dialog semantics, Escape handler, focus entry/trap/restore, or background inerting; while open, keyboard and screen-reader users can still reach the page behind it. The header trigger also does not expose its expanded state or control relationship. AdminGameData defines another custom modal with `role="dialog"`/`aria-modal` and Escape/outside-click close, but no focus management; it should use the existing Radix-based `ConfirmDialog`/Dialog pattern. The Radix-based `ConfirmDialog` already demonstrates a safer pattern.

Recommended remediation: replace the custom modal/drawer wrappers with Radix Dialog (or implement the complete focus lifecycle), add an accessible title relationship and `aria-expanded`/`aria-controls` on the trigger, and test initial focus, Tab wrap, Escape, outside click and focus restoration on desktop and mobile.

### Low — Date picker popover exposes an unnamed dialog

Files: `src/components/ui/popover.tsx`, `src/components/ui/date-picker.tsx`.

The shared Popover renders its content as `role="dialog"` but does not expose an `aria-label` or `aria-labelledby` prop. The DatePicker labels its trigger, but that accessible name is not automatically inherited by the separate dialog. Screen-reader users can therefore enter a dialog with no announced purpose.

Recommended remediation: allow Popover content to receive `aria-label`/ `aria-labelledby` and provide a localized label such as the date field's name. Add a screen-reader semantics test for the date picker.

### Medium — Find Your Friend SQL security suite exists but is not part of CI, with quota/concurrency gaps

File: `supabase/tests/find_your_friend.sql`.

Correction to the initial pass: a transactional SQL integration suite does exist. It creates isolated fixture accounts, runs inside one transaction, and rolls everything back. It already verifies anon/authenticated table restrictions, private-schema/RPC access, public-profile privacy, mutual Like and contact reveal, unmatch revocation, block behavior, and admin-only report review. This is a strong positive control. However, the current GitHub CI workflow runs Node tests, Python tests and Vite build only; it does not execute this SQL suite. The SQL suite also does not currently cover concurrent swipe races, the 120/day swipe limit, the 5/day report limit, existing-user backfill/opt-out preservation, or preference validation/pagination edge cases.

Recommended remediation: keep the transactional fixture approach and automate it against an ephemeral Supabase/Postgres test database or a dedicated local Supabase CI job. Add the missing quota, concurrency, backfill and validation cases. Do not run this fixture script against production unless the stated rollback/fixture assumptions have been independently verified.

### Medium (conditional) — pg_net HTTP functions have broad role grants

Live SQL shows `pg_net` is installed in the `public` extension namespace; its `net.http_get/post/delete` functions are SECURITY INVOKER but have EXECUTE for anon/authenticated, and those roles also have USAGE on `net` plus INSERT/SELECT on the request/response queue tables. The only public wrapper found in repo/Production, `push_enqueue(text,uuid,uuid)`, is SECURITY DEFINER with pinned empty search_path and is not executable by anon/authenticated, which is a good control. However, if the `net` schema is included in PostgREST's exposed schemas, any user could call the HTTP queue functions directly and use the database as an outbound-request proxy. The current API exposed-schema setting could not be verified from the available project metadata.

Recommended remediation: confirm `net` is not in Supabase API > Exposed schemas; revoke EXECUTE and queue-table privileges from anon/authenticated regardless, keeping only the database/cron roles that require them. Move the extension metadata out of `public` if supported by the current pg_net deployment and test the scheduled push flow afterward. No function or grant was changed during this audit.

### Medium — Supabase leaked-password protection is disabled

The live Supabase Security Advisor reports leaked-password protection disabled. This does not expose existing passwords, but it means Auth does not reject passwords known to appear in breach datasets during password creation/change. Enable leaked-password protection in Supabase Auth settings after checking the project's current password policy and user messaging; test registration, password reset and password-change flows so affected users receive a clear, actionable message.

### Medium — Production security_hardening assertion fails for two trigger functions with API EXECUTE grants

Files: `supabase/tests/security_hardening.sql`, `supabase/migrations/20261121040000_pro_tournament_sources.sql`, `supabase/migrations/20261215035640_community_macros_moderation_guard.sql`.

The repository's read-only `security_hardening.sql` assertion was executed against Production and failed. Live privilege checks identified:
- `public.community_macros_guard_hidden()`: `SECURITY DEFINER`; `service_role` still has EXECUTE. Its migration revokes from PUBLIC/anon/authenticated but omits service_role.
- `public.rovlab_legacy_pro_source_key()`: `SECURITY INVOKER`; anon, authenticated and service_role still have EXECUTE. It was created after the earlier hardening migration and has no corresponding revoke.

Both are attached to triggers. PostgreSQL rejects direct invocation of trigger-returning functions outside trigger context, so no direct RPC data-mutation path was confirmed. This is nevertheless a failed least-privilege invariant and the existing SQL test correctly detects it.

Recommended remediation: create a **new** migration (do not edit already-applied migrations) that explicitly revokes EXECUTE on both functions from `PUBLIC, anon, authenticated, service_role`; preserve trigger execution, which does not require those API roles to hold EXECUTE after the trigger is created. Rerun `supabase/tests/security_hardening.sql` in a controlled environment and add it to SQL CI.

## Live Cloudflare Workers and D1 review (read-only, 2026-12-21)

### Medium — Cloudflare zone has no managed WAF ruleset entrypoint

Read-only inspection of the live `rovlab.app` zone on 2026-12-21 found no entrypoint in `http_request_firewall_managed`. The only custom WAF ruleset contains one enabled rule blocking the Ahrefs User-Agent. The only Cloudflare rate-limit rule is 5 POST requests to `/api/upload` per IP per 10 seconds. Zone `security_level` is `medium`, and Browser Integrity Check is enabled. This means there is no active Cloudflare managed-rule baseline at the zone level; app-level authorization/RLS and the request proxy still provide important protections, but do not replace common exploit-signature filtering.

Recommended remediation: evaluate enabling the Cloudflare Managed Ruleset available to the current plan, beginning in log/simulate mode if available, then review false positives before blocking. Add narrowly scoped rate limits for public high-cost endpoints only where application-level quotas do not already provide sufficient protection. Do not challenge every API route indiscriminately because that could break Supabase auth, Discord callbacks and share rendering.

### Low — Cloudflare minimum TLS version is 1.0

Live zone settings report `min_tls_version=1.0`, `tls_1_3=on`, SSL mode `strict`, and an active certificate with no validation errors. The apex HTTP URL was independently checked and redirects to HTTPS despite the Cloudflare `always_use_https` setting being off, so the redirect currently works through the hosting path. Minimum TLS 1.0 still permits legacy protocol negotiation; consider raising it to TLS 1.2 after checking traffic/compatibility, then verify TLS 1.3 remains available. No TLS or redirect setting was changed.

### Low/Medium — request-proxy Worker deployment settings drift from Wrangler config

Cloudflare live settings for `rovlab-request-proxy` show `workers_dev_enabled=false` and `preview_urls_enabled=false`, while `cloudflare/request-proxy/wrangler.toml` sets both `workers_dev=true` and `preview_urls=true`. A future `wrangler deploy` could therefore expose additional workers.dev/preview hostnames that are not currently enabled. Align the file with the intended production posture or document why the live dashboard overrides are deliberate.

All seven active route patterns have `request_limit_fail_open=true`. If an applicable Workers request limit is reached, Cloudflare can bypass the Worker and send traffic to the origin. This preserves availability and the Vercel fallback still validates requests, but it also bypasses the Worker's cache/bot filtering and can increase Vercel/API load during a limit event. The account is currently on Workers Paid, so this is a contingency rather than an observed daily-cap failure. Decide explicitly whether fail-open availability or fail-closed cost protection is preferred, and add an alert/runbook for the fallback.

### Discord bot Worker — source/schema are not tracked in this repo

- Cloudflare has a live `rovlab-discord-bot` Worker with `workers.dev` enabled. It has no custom route or Cron schedule; the Discord interactions endpoint is served on its workers.dev hostname, and `api/discord/link/complete.ts` proxies the browser link flow to its `/api/link/complete` endpoint.
- The Worker has four deployed source files (`index.js`, `lfg.js`, `commands.mjs`, `discord-emojis.js`) but none are present in this repository. Its D1 database `rovlab` (131 KB) also has no tracked migration/schema. This is a source-of-truth and recovery risk: the bot cannot be reviewed, tested, or reproduced from the repo. Export it into a versioned `workers/discord-bot/` directory or a dedicated repository, including the D1 schema and Wrangler config.
- Good controls observed in the deployed code: Discord Ed25519 signature verification with a 5-minute timestamp window; one-time 256-bit link token stored as SHA-256 hash and expiring after 10 minutes; one-to-one unique `rov_user_id` mapping; 30-second per-Discord-user `/link` cooldown; Supabase access-token validation before D1 linking; `/setup` restricted to the configured guild and members with Manage Guild/Administrator permissions; user-facing profile output excludes contact details.
- **Medium — unbounded Discord interaction body:** `POST /interactions` calls `request.text()` before signature verification and has no Content-Length or streaming byte cap. The endpoint is public on workers.dev; invalid signatures are rejected, but an attacker can still force the Worker to buffer a very large body before rejection. Add a small streaming cap (e.g. 64 KiB) and reject oversized requests before Ed25519 verification.
- **Medium — LFG membership checks are race-prone:** `createLfg()` checks for an existing open post/active team membership and then inserts in a later D1 batch. `joinTeam()` checks whether the user is already in another active team, then performs an insert that checks team capacity but does not repeat the cross-team membership condition atomically. D1 has only the composite `team_members(team_id, discord_user_id)` primary key; there is no unique partial index on one active team per Discord user or one open post per creator. Concurrent Discord interactions can therefore create duplicate active posts/teams or put one user in multiple teams. Enforce these invariants with partial unique indexes or an atomic conditional write; update close/expire paths to mark all team members left before adding the uniqueness constraint.
- **Medium — filled LFG posts cannot be closed/expired:** `cancelPost()` updates only `status='open'`, while the component still offers the close action for a filled post. `expireStale()` also expires only open posts, so a post that reaches `status='filled'` can never be closed by its creator and will not transition to expired after its `expires_at`. The autocomplete cancel list also returns only open posts. No filled rows exist in the current D1 snapshot, so this is a code-path bug not yet observed in live data. Allow closing open/filled posts and expire both states after the deadline.
- **Low — stale membership rows on team close/expiry:** `cancelPost()` and `expireStale()` update team status but do not set related `team_members.membership_status='left'`. One joined row currently remains attached to an expired team. Current active-membership queries join against team status, so it does not block the user today; it is inconsistent state and must be fixed before enforcing a unique active-membership index.
- **Medium — LFG expiry is not autonomous:** `expireStale()` runs only when a command or component is invoked; the Worker has no Cron schedule. A read-only D1 check found one `lfg_posts` row still `open` and one `teams` row still `recruiting` even though both expired on 2026-11-14. The Discord announcement buttons can therefore remain visually active after expiry, while clicks are rejected by the server. Add a scheduled expiry job (or a reliable scheduled Worker trigger) that marks posts/teams expired and updates their announcement messages without waiting for another user command.
- **Low — D1 retention and query indexing:** the Discord D1 database has no Cron schedules or cleanup triggers. `discord_link_tokens` and `bot_audit_logs` have no retention cleanup; `lfg_posts`/teams are marked closed/expired but retained. Current counts are small (10 LFG posts, 9 teams, 17 audit logs, 1 consumed link token, 0 reports), so this is not an immediate storage issue. Add a retention policy for consumed/expired tokens and old audit/activity rows. Query-plan checks show the team-announcement lookup scans `lfg_posts` and builds a temporary sort; consider `(team_id, created_at DESC)` and a creator/status index if the bot grows. The `reports` table currently has zero rows and no current command path was found; verify whether it is planned or legacy.
  
### Low — deployed Supabase Edge Function CORS allowlists are inconsistent with the current repo

A read-only comparison of live Edge Function bundles found different embedded `_shared/cors.ts` default allowlists. The current repo allows the three active Preview origins (`rovlab-9wkwk4104`, `rovlab-git-183`, `rovlab-git-113`), but deployed defaults vary: `avatar` and `rank-verification-evidence` include all three; `ai-coach` includes only `git-113`; `hero-videos`, `push`, and `rank-verification-submit` include only `git-113`; `game-fetch`, `scoreboard-ocr`, and `pro-stats` include no Preview origin. Production `rovlab.app` remains allowed. The helper also merges `CORS_ALLOWED_ORIGINS` from function environment variables; those secret/config values were not retrieved, so the effective live allowlist could be broader than the embedded defaults. This is a deployment-parity risk that may cause Preview builds to fail CORS on some flows.

Recommended remediation: verify effective OPTIONS responses from each active Preview origin (or inspect the non-secret CORS_ALLOWED_ORIGINS configuration), then deploy the current shared CORS helper with each function that is intended to support Preview testing. Keep production-only functions intentionally restricted if that is the policy, but document the exception.

### Low — deployed Hero Videos filter still accepts Mod Skill videos

The live `hero-videos` v31 `filter.ts` is older than the repo copy. The current repo adds `isModSkillTitle()` and applies it both to fresh YouTube results and `sanitizeCached()`; the deployed copy does neither. Consequently, Mod Skill clips can still enter the live result/cache even though the current repository intentionally excludes them. Deploy the current filter and invalidate or allow the existing per-hero cache to refresh under the new filter; test both fresh results and stale-cache fallback.

### Low — deployed scoreboard OCR omits the admin-unlimited flag returned by the quota RPC

Files: `supabase/functions/scoreboard-ocr/index.ts`, `src/pages/Matches.tsx`; deployed Edge Function `scoreboard-ocr` v30.

The live database function `consume_ocr_quota` correctly bypasses personal quota/cooldown for admin and super_admin users and returns `user_unlimited=true` with `user_remaining=null`. The current repo Edge Function includes `unlimited: q.user_unlimited === true` in both legacy and batch responses, but deployed v30 omits that field. The Matches page uses `res.unlimited === true` to show “โควต้าส่วนตัวไม่จำกัด”; with the deployed response, an admin instead sees “เหลือโควต้าวิเคราะห์วันนี้ 0 รูป”. The server still allows the admin request, so this is a misleading quota indicator rather than a quota bypass/failure. Deploy the current entrypoint and verify an admin sees the unlimited state while regular users still see their remaining quota.

### Low — Seasonal Events Worker has no automated regression tests

The live `rovlab-seasonal-events` Worker source matches `workers/seasonal-events/index.js`, and the implementation has good input/rate/retention controls, but the repository contains no tests for this Worker. Its 2 KiB request cap, Unicode/profanity normalization, URL/control-character rejection, HMAC IP hashing, 8-second atomic rate limit, one-day D1 cleanup trigger, and CORS preview policy are all security-sensitive behaviors that could regress silently. Add a Worker test harness with D1 mocks/miniflare and include it in CI. The Discord Bot has the larger source-of-truth/testing gap noted above.

### Low — retired legacy Supabase Edge Function remains deployed

The live project lists an additional active function, `make-server-b2992ca8`, which is not tracked in the repository. Its deployed source is only a 162-byte stub returning HTTP 410 and contains a comment identifying it as a retired Figma Make KV prototype that is safe to delete. It currently exposes no data or behavior, but leaving an untracked function deployed makes the live function inventory differ from source control. Remove it from the Supabase dashboard after confirming no client or old bookmark still calls it, or add a tracked retirement note if it must remain for compatibility.

### Seasonal Events Worker — source parity confirmed

- `rovlab-seasonal-events` deployed `index.js` exactly matches `workers/seasonal-events/index.js` in the repo; its D1 schema and migrations are tracked.
- Good controls: request body streamed and capped at 2 KiB, prayer length capped at 120 Unicode characters, URL/control characters rejected, profanity normalization/blocklist check, HMAC-SHA256 IP hash (raw IP not stored), atomic 8-second per-IP rate limit, and D1 trigger deletes rows older than one day on new insert. The frontend polls only while the event is active and page visible, at 60-second intervals.
- CORS accepts any hostname beginning `rovlab-` and ending `.vercel.app`; this is broader than an explicit preview allowlist. The API is intentionally public and the README correctly says CORS is not authentication; retain server-side rate/validation and consider enumerating active preview origins if the preview wildcard is no longer needed.

## Live Edge Function deployment parity (read-only, 2026-12-21)

The Supabase project currently has 10 deployed Edge Functions. Entrypoint comparison against the audit branch found:

- Exact entrypoint matches: `hero-videos`, `ai-coach`, `avatar`, `rank-verification-submit`, `push`, `game-fetch`, `rank-verification-evidence`.
- `scoreboard-ocr` differs by two response fields: Production omits `unlimited` in both legacy and batch success responses, while the repo returns `unlimited: q.user_unlimited === true`. The live quota RPC still bypasses the personal quota for admins, so enforcement works; however, `Matches.tsx` reads `res.unlimited` and will show an admin `remaining = 0` instead of the unlimited state. Redeploy the current function source to fix the UI.
- `pro-stats` is older than the repo. Production does not read/validate `version: 2` and lacks the compatibility guard that rejects non-RPL pages from old clients. The current Admin UI sends `version: 2` and writes through `admin_import_pro_stats_v2`, so the normal current flow works. But the live legacy parser accepts any Liquipedia page; an old client could then pass those rows to the legacy `admin_import_pro_stats` RPC, which hardcodes the RPL Winter source and could overwrite the wrong bucket. This is an admin data-integrity risk, not an unauthenticated exploit. Redeploy the repo version and test both the legacy RPL path and the version-2 tournament path.
- `hero-videos` entrypoint matches, but its deployed `filter.ts` is older than the repo. It lacks the `isModSkillTitle()` checks in both `pickVideos()` and `sanitizeCached()`, so the Edge Function can still store Mod Skill videos in `hero_video_cache`. The client service's `withoutModSkillVideos()` filters them before Hero Detail renders, so the current UI hides them; the remaining drift is stale server-side cache/API data. Redeploy the current filter so existing cache rows are sanitized on the next request and new refreshes do not store those videos.
- The deployed `_shared/cors.ts` copies are not uniform. `avatar` and `rank-verification-evidence` match the repo's current default origin list; the other deployed functions use older lists. Production origins (`rovlab.app`, `www.rovlab.app`, `rovlab.vercel.app`) remain present, but some copies omit the current preview origins (`rovlab-9wkwk4104-bearcarrot.vercel.app`, `rovlab-git-183-bearcarrot.vercel.app`) and some omit all preview origins. The helper can add `CORS_ALLOWED_ORIGINS` from function environment, but that environment value could not be inspected in this pass. If it does not compensate, Coach AI/OCR/Pro Stats/game fetch and other affected calls will fail browser preflight from those preview domains. Redeploy shared CORS changes consistently or verify the environment allowlist; test OPTIONS preflight for production and each approved preview origin.
- Production also has `make-server-b2992ca8`, which is absent from the repository. Its deployed code is a retired stub returning HTTP 410 with `verify_jwt = true`; no active capability was found. Remove it from the Supabase dashboard after confirming no legacy client still calls it.

No Edge Function was deployed or changed during this audit.

## Migration history and reproducibility

- The live Supabase migration ledger has **136 entries**, while the repository contains **116 migration SQL files**. The identifiers/names do not map one-to-one because historical migrations were manually applied, renamed, consolidated, or superseded; the README correctly warns that these filenames are not Supabase CLI-compatible and `supabase db push` must not be used.
- Two source files still contain stale `NOT APPLIED YET` comments even though their effects exist in Production: `20261005_profile_contact_links.sql` (live `profiles.contact_links` exists) and `20261013_match_my_items.sql` (live `match_results.my_items` exists). Some other files are explicitly marked `SUPERSEDED` and should remain excluded from replay.
- Read-only schema checks also confirmed `effect_tag_styles`, `user_tier_lists`, `friend_swipes`, and the current friend RPCs exist. `friend_swipe_activity` is not a table; its migration intentionally removes the old duplicate-write trigger and folds aggregate stats into `admin_dashboard_extras()`.
- This is a deployment/recovery reproducibility risk rather than a confirmed live schema defect. Keep the current manual-apply workflow; add a migration manifest mapping each tracked file to its actual applied ledger entry (or explicitly mark it superseded/merged), and maintain a current schema dump for rebuilding a fresh environment. Never replay the directory blindly.

## Live Supabase production verification (read-only, 2026-12-21)

The linked production project was checked with migration history, Security Advisor, Performance Advisor, and read-only SQL. No data, schema, auth setting, or migration was changed.

- Production migration history includes `20261218024142_friend_discovery_default_opt_out`, `20261218120000_profile_covers`, `20261218130000_friend_swipe_activity`, `20261218190000_admin_dashboard_friend_swipe_rollups`, and `20261220120000_friend_match_profile_cover`. The default-discoverability change is therefore live.
- Live column default: `friend_preferences.is_discoverable = true`.
- Aggregate check: among **5,027** active profiles with a non-empty display name, **5,027 are discoverable**, **0 have opted out**, and **0 are missing a preference row**. This is the actual current state, not just a source-code possibility. In the UI, the toggle is only visible in the Find Your Friend Preferences tab; the initial Discover view/onboarding does not explicitly say the profile is already visible to other players. The product should surface the setting clearly and decide whether opt-out-by-default remains the intended consent model.
- Direct `SELECT` privilege checks for `anon` and `authenticated` are false on `friend_preferences`, `friend_swipes`, `friend_matches`, `friend_blocks`, and `friend_reports`; only `service_role` has direct SELECT. These five tables have RLS enabled with no policies, which is an intentional deny-by-default design.
- `profiles` has a table-level SELECT grant to anon/authenticated, but its only SELECT RLS policy is `auth.uid() = id`; anon therefore sees no rows, and authenticated users can read only their own profile. Public profile access goes through the sanitized `get_public_profile` / `get_public_profile_v2` RPCs. Since all profile columns have SELECT privilege for anon, revoke the unnecessary anon table SELECT grant as a least-privilege improvement after confirming no anonymous direct-table call remains; this is not a current data leak because RLS denies anon rows. Column-level UPDATE grants are also correctly restricted: authenticated users can edit display name, bio, game name, handle, contact links and preferred lanes/heroes, but cannot update `avatar_url`, `cover_url`, `cover_updated_at`, `account_status`, `verified_category`, `verified_rank`, or `rank_code`. This protects avatar/cover upload paths and verified-rank integrity.
- The repository's read-only `supabase/tests/security_hardening.sql` assertion was run against Production. It **failed** because `community_macros_guard_hidden()` retains `service_role` EXECUTE and `rovlab_legacy_pro_source_key()` retains anon/authenticated/service_role EXECUTE. Both are trigger functions and cannot be directly called outside trigger context, so this is a least-privilege/test-regression issue rather than a confirmed data-access exploit. Separate follow-up SELECT checks passed: all **149** SECURITY DEFINER functions across `public` and `private` have `search_path=""`, and no public table has RLS disabled. See the finding above.
- `friend_blocks` has a unique `(blocker_id, blocked_id)` constraint plus a reverse index, but no primary key. This is not a duplicate-block vulnerability; a composite primary key is an optional integrity improvement.
- Security Advisor: 17 anon-executable SECURITY DEFINER functions, 94 authenticated-executable SECURITY DEFINER functions, leaked-password protection disabled, pg_net installed in `public`, and GraphQL schema visibility warnings (44 tables for anon, 60 for authenticated). The 17 anon functions are mostly deliberate public-read/utility RPCs. The outlier `admin_update_community_content_report(uuid,text)` is also executable by anon, but its live body checks `public.is_admin()` before any update; `is_admin()` returns false when `auth.uid()` is null. No anon privilege escalation was confirmed. Still, explicitly revoke EXECUTE from anon on this admin RPC to enforce least privilege and remove the misleading Advisor warning.
- A read-only inventory of admin-prefixed SECURITY DEFINER functions found the apparent wrappers without an inline `is_admin` check delegate to guarded functions (`admin_import_pro_stats_v2`, `admin_set_role`) or use `is_moderator()` / `is_super_admin()`. The other anon-executable RPCs return public data with explicit filters/limits, or enforce input validation and rate limits (`submit_contact_message` has per-email, per-user and global daily caps). Keep those checks as the first operation in each privileged function.
- GraphQL schema visibility warnings do not themselves bypass RLS. If the app does not use Supabase GraphQL, consider disabling the extension or narrowing role grants after checking dependencies; do not revoke table privileges blindly.
- Performance Advisor: 5 RLS init-plan warnings (`community_draft_reactions`, `community_drafts`, `community_tier_list_reactions`, `community_tier_lists`, `user_tier_lists`); 13 multiple-permissive-policy warnings; 36 unindexed foreign keys; 21 unused indexes; and one no-primary-key warning (`friend_blocks`). Within the friend tables, `friend_reports.reported_user_id` lacks a covering index (the unique `(reporter_id, reported_user_id)` index does not cover lookups by the second column); `friend_blocks` already has a unique pair index and reverse index. Prioritize `(select auth.uid())` fixes and indexes for measured hot joins/FK deletes. Do not drop unused indexes based only on low-traffic advisor statistics; first check query plans and a representative traffic window.
- Cloudflare R2 live configuration: bucket `rovlab-assets` is in APAC, custom domain `assets.rovlab.app` is active, and the only lifecycle rule aborts incomplete multipart uploads after 7 days; there is no object-expiration rule to clean orphaned guide covers. Its live CORS policy is recorded in the finding above. Live Cache Rules show a general `assets.rovlab.app` rule respecting origin TTL for browser and edge; `/hero-icons/*` and `/tarot/*` override browser TTL to 1 year while respecting origin TTL at edge. No dedicated short-TTL rule exists for `/avatars/`, `/covers/`, `/guides/community/`, or `/announcements/`, so their origin `max-age=31536000, immutable` controls both browser and edge caching.
- Production `pg_cron` has one active daily retention job (`17 20 * * *` UTC) invoking `public.run_daily_retention()`. The last 7 recorded executions (Dec 14–20) all succeeded in under 100 ms. The function prunes activity older than 90 days, read notifications older than 90 days, unread notifications older than 180 days, guide upload counters older than 14 days, push jobs older than 30 days and cron run logs older than 7 days. Its EXECUTE privilege is revoked from anon/authenticated/service_role; only postgres can execute it, so the null-UID guard does not expose a public cleanup endpoint. This confirms the Supabase retention schedule is active; the Discord D1 cleanup gap is separate and is not covered by this Postgres job.
- Read-only `pg_stat_statements` snapshot: `get_friend_candidates` has 452 runtime calls across two parameterized shapes, weighted mean about **130 ms**, with a maximum of **2.83 s**; `get_friend_matches` has 157 calls, mean about **11 ms** (max 414 ms); `get_friend_preferences` has 647 calls, mean about **6.7 ms**. Candidate discovery is the hot path to watch as the user base grows, but its current average does not justify a premature redesign.
- Table stats show `community_tier_lists` at about 101 rows / 768 KB and `user_combos` at about 465 rows / 392 KB despite high sequential-scan counts; these are currently small tables, so do not add indexes solely to silence Advisor warnings without checking query plans. The unused-index list also includes primary-key and uniqueness indexes (for example `user_activity_events_pkey`, `user_build_items_pkey`, `friend_reports_unique_pair`); never drop integrity indexes just because `idx_scan = 0`. Review the actual constraint dependencies and a representative stats window before any index removal.
- Leaked Password Protection is currently disabled in Supabase Auth. Recommend enabling after reviewing the signup/password-reset UX and communicating any policy impact; no setting was changed during this audit.

## Positive controls observed

- Supabase tables for Find Your Friend have RLS enabled and direct client table grants revoked; narrow RPCs are used for private reads and writes.
- `rank-verification-submit` already enforces a 2.1 MB raw request limit using both a declared-length check and a bounded stream, before parsing JSON; the deployed version 17 entrypoint was fetched and matches the repo exactly. This is a positive control and is excluded from the unbounded-body finding.
- Web Push stores endpoints through an RPC that validates against known push-service hostnames; the sender repeats the same allowlist, disables redirects (`redirect: "manual"`), applies a 10-second timeout, caps encrypted payload size, and uses a constant-time webhook-secret comparison.
- Notifications avoid Supabase Realtime; the unread badge polls every 15 minutes only while the tab is visible and refreshes on return only when the last count is at least 5 minutes old. Push messages trigger an immediate refresh for devices that enabled Web Push.
- Match analysis stores only the user's own `match_results` rows (RLS select/insert/delete, no UPDATE), has a unique `(user_id, played_at, duration_sec)` constraint against duplicate saves, and does not store the original scoreboard screenshot or other players' nicknames. The OCR quota RPC refunds the global/user attempt when Gemini itself fails, while retaining the global daily cap for admins.
- Live Supabase deployment parity: deployed `avatar` v32, `ai-coach` v51, `game-fetch` v26, `push` v2, and `rank-verification-evidence` v12 entrypoints match the current repo. `pro-stats` v27 retains its `is_admin()` guard (the initial missing-admin finding was incorrect) but lacks the current version-2 compatibility guard; `hero-videos` v31 has a stale server-side filter.
- Candidate queries exclude prior passes/swipes, blocked pairs, inactive profiles and existing matches. Discoverability is enabled by default for eligible existing profiles; this is tracked as a high-priority privacy finding above.
- Game name/contact links are returned by the Match RPC, not the candidate RPC; this aligns with the mutual-match disclosure requirement.
- Friend swipe writes use an advisory lock and a 120-actions-per-24-hour server-side limit.
- Vercel upload authorization calls `is_admin()` using the caller's own bearer token; object keys are generated server-side and announcement deletion is restricted to the expected owned URL shape.
- Public Supabase proxy tables are allowlisted and read query shape/length are constrained; however, there is no application-level row/response-byte cap (tracked above). The Worker distinguishes public anonymous cacheable reads from authenticated pass-through responses.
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
7. Check long English labels, dynamic counts and profile-cover crops at narrow widths; test reduced motion and keyboard-only flows.

## Next audit passes

- [x] Inventory and source-level scan of all 59 `src/pages/*` route files; deeply reviewed the highest-risk flows (Find Your Friend, Profile, Favorites, Item Build, Macro Planner, Match analysis, Admin Game Data) and mapped the route inventory to Design.md. Full visual/browser QA remains outstanding.
- [x] Reviewed shared input/dialog/date-picker primitives, FilterChip/tab semantics, Modal, MobileDrawer, Header and form label patterns. Further component-by-component review and real assistive-technology tests remain outstanding.
- [x] Initial pass over all 20 `api/*` endpoints and 27 `supabase/functions/*` source files for auth, ownership, quotas, CORS, input validation, timeouts and error leakage; continue deeper line-by-line verification and adversarial tests.
- [x] Static source sweep of all 116 migration files for RLS, SECURITY DEFINER functions, grants, triggers, and ordering-sensitive changes; detailed checks covered auth/admin boundaries, quotas, push, retention, community moderation and Find Your Friend. Read-only live Supabase verification also covered migration history, effective grants, RLS policies, SECURITY DEFINER search_path settings, Security Advisor output, pg_cron runs and selected query statistics.
- [x] Static review of Worker cache keys, purge tags, TTLs, origin handling, cacheable vs authenticated response separation, and request budgets; read-only live verification of R2 CORS/cache/lifecycle, Worker routes/settings, deployed Seasonal Events source parity, Discord Bot source/D1 and request-proxy fail-open settings. [ ] Add adversarial cache-variant/cache-poisoning tests and verify request-proxy deployed bundle parity.
- [x] Run typecheck, full Node tests, Python tests, Vite build and Security workflow on the review branch; complete CI and Security runs have succeeded on audit commit `61ab303` (including typecheck, Node tests, Python tests, Vite build and security workflow). Subsequent changes are documentation-only; the latest commit `42a223b` has no new CI/Security run, while its Vercel check is currently failing with the known build-rate-limit condition. Browser-level accessibility and visual tests remain outstanding.
- [ ] Verify iPhone Safari and iPad layouts, light/dark themes, keyboard navigation and reduced motion.
- [ ] Complete line-by-line review of all API/Edge Function handlers and feature routes; add adversarial tests for the confirmed issues, then rerun CI. Current work is a source/configuration audit, not a full penetration test.

## Safety boundary

Do not apply migrations, change production Supabase settings, deploy Workers, modify production data, or merge this audit branch without a separate explicit go-ahead after review.

## Continued verification — 2026-12-21

### Low/Medium — production-entry JavaScript chunk exceeds Vite's 500 kB warning threshold

The latest available Vercel Preview build for this branch completed successfully on commit `8a2b1144` (deployment `dpl_Gq7wwaEBJPjmGyokEwMkfrkiqnou`). Its build output reports:
- Main entry `index-C2wnKzAs.js`: **747.55 kB minified / 230.59 kB gzip**.
- `AdminHub` route chunk: **339.24 kB / 84.24 kB gzip**.
- Vite emitted the standard warning that some chunks exceed 500 kB after minification.

The app already uses route-level lazy loading, so the AdminHub chunk is not necessarily part of the initial transfer. The main entry is the higher-priority target: inspect its dependency graph and move non-critical/heavy modules behind dynamic imports or deliberate manual chunks where that improves first-load parse/execute time. Measure on a representative mid-range mobile device before changing chunk boundaries; do not split blindly or increase request count for small modules.

### Validation state — Preview is not built from the current PR head

At the time of this check, PR #586 is still open and draft. Its current head is `9bff8b678b1c8806a980371b5871281cf37994d4`, while the latest READY Vercel Preview was built from `8a2b1144a4b1166daf8958fdb9b0196cf3327c40`, which is **four commits behind** the PR head. The four intervening commits only update `docs/repo-audit-2026-12-20.md`, but the READY deployment must not be described as a build of the current head.

GitHub Actions returned no pull-request workflow runs for the current head when queried. The combined commit status reports Vercel failure, and the PR timeline contains a deployment-rate-limit error (`api-deployments-free-per-day`). Therefore the latest confirmed validation remains the earlier successful full CI/Security run on `61ab303`; current-head CI has not been independently confirmed. The successful Preview build on `8a2b1144` is useful evidence for that earlier documentation snapshot only.

No application code, production configuration, database, or user data was changed during this continued verification.

### Medium — Profile editor labels are not programmatically associated with their controls

File: `src/pages/Profile.tsx`.

The shared local `Field` wrapper renders its `label` in a sibling `div`, but it does not accept an `id`/ `htmlFor` pair and does not wrap the child control. The Display Name, Bio and In-game Name fields render `Input`/textarea elements without an `id` or `aria-label`. Their visible text therefore does not provide a programmatic accessible name for screen-reader users; placeholders are not a substitute for labels.

Recommended remediation: make `Field` require a stable control ID and render `<label htmlFor={id}>`, pass that ID to the child input/textarea, and add an explicit accessible-name contract for compound controls such as `ContactLinksEditor`. Add a test that checks every Profile form control has an associated label or accessible name.


## Continued verification — 2026-12-21 (pass 2)

### Medium — several JSON endpoints enforce field/decoded-image limits only after parsing the request body

Confirmed in the current branch source:
- `supabase/functions/ai-coach/index.ts`: authenticates first, then calls `req.json()`; prompt is capped at 2,000 characters, but the raw body and client-provided `context` do not have a corresponding byte cap before parsing.
- `supabase/functions/avatar/index.ts`: authenticates first, parses JSON, then checks base64/decoded image size (500 KB avatar / 1 MB cover). The decoded-image cap does not bound the JSON parser's initial allocation.
- `supabase/functions/scoreboard-ocr/index.ts`: authenticates first, parses JSON, then checks 3-image, per-image 1.5 MB and aggregate 4 MB decoded limits. Again, these checks occur after JSON parsing.
- `supabase/functions/hero-videos/index.ts`: public POST parses JSON before validating the short hero slug; the expected payload is tiny but no raw-body cap is present.
- Admin-only `pro-stats` and `game-fetch` handlers also parse JSON without an explicit raw-body cap. Their authorization checks run first, which reduces exposure but does not replace a request-size limit.

Recommendation: add a shared bounded JSON reader (Content-Length precheck plus streaming byte cap; do not trust Content-Length alone) with endpoint-specific small limits. For image endpoints, retain the existing decoded-byte and MIME-signature checks after bounded parsing. For AI Coach, validate the shape and size of `context` independently before quota consumption/provider work. This is a resource-exhaustion hardening item; no exploit was executed and no production behavior was changed.

### Low/Medium — Find Your Friend migration naming and integration-test prerequisites are misleading

- `20261218024142_friend_discovery_default_opt_out.sql` says “discoverable by default” in its SQL comment, changes the column default to `true`, backfills eligible existing profiles as discoverable, and creates a trigger that enables discovery for newly eligible profiles. The filename says `default_opt_out`, which communicates the opposite behavior. Rename the migration only if the migration system permits it safely; otherwise correct the naming/documentation in a follow-up migration note and product copy.
- `supabase/tests/find_your_friend.sql` says it should run only after `20261217000000_find_your_friend.sql`, but its assertion that newly eligible profiles are discoverable depends on the later `20261218024142_friend_discovery_default_opt_out.sql` trigger. Running it after only the first migration is expected to fail. Update the test header to require both migrations (and confirm the rollback fixture still works on a disposable database).

### Worker cache review — additional positive controls confirmed

- `/api/sb` restricts public table reads to an explicit table allowlist, rejects malformed/oversized query strings, and validates PostgREST query shape.
- The legacy per-data-center cache refuses variant requests carrying `Range`, `Prefer`, profile headers or non-JSON Accept values, preventing one response representation from contaminating another cache entry.
- `/sb-rest/*` only caches recognized anonymous public reads with the fixed public key/header set. Authenticated and other pass-through responses are marked `private, no-store` when Workers Cache is enabled, avoiding cross-user cache leakage.
- Cache purge requires a bearer token, checks `is_admin()` using that caller's JWT, limits purge tags, and returns errors without caching the purge response.
- The query parser caps parameter count and validates reserved PostgREST parameters. Existing tests include a parity check between the Worker query parser and its test copy.

These are source-level controls; adversarial cache poisoning/variant tests and deployed Worker bundle parity remain unverified.

### Current branch validation snapshot

PR #586 remains open and draft on `audit/2026-12-20`; the current head at this pass is `ebbea6054a535da3e154767a0c50b3cc2a3d7f38`. The current-head Vercel deployment was cancelled by the Ignored Build Step because the diff contains documentation only; this is an intentional build skip, not a failed application build. The latest READY Preview remains based on `8a2b1144`, before the documentation-only commits. No GitHub Actions run was returned for the current head at the time of this check. Do not report the current head as having a fresh CI or Preview build.

### Scope close-out

- Source inventory/static pass: 20 API files, 27 repo-tracked Edge Function files (including shared modules), 116 Supabase migration files, 59 page route files and 204 test files were counted from the current branch tree. Selected high-risk paths were reviewed in detail; the rest received a source-level pattern/ownership scan.
- Live read-only checks already documented above cover selected Supabase grants/RLS/SECURITY DEFINER settings, Advisor findings, retention job, query stats, Cloudflare R2 settings and selected deployed-function parity. No live write was performed.
- This is sufficient to close the **static repository audit pass**, not to certify the application as vulnerability-free. Browser/device visual QA, assistive-technology testing, adversarial runtime testing, remaining feature-service deep dives and current-head CI/Preview validation are still outstanding and require an environment with browser access and a fresh successful build.
- No application source, migration, production setting, production data, deployment configuration or live resource was changed in this pass. Only this audit document was updated.


## Implementation pass — 2026-12-21 (in progress)

The user approved implementation and explicitly chose automatic Find Your Friend discoverability. Changes below are committed to this audit branch only; no production deployment, database migration execution, or merge was performed.

### Implemented in the audit branch

- Find Your Friend: retained the existing default-discoverable behavior; added a clear in-product notice and shortcut to Preferences; documented default visibility in the Privacy Policy; added SQL assertions for the new default and for preserving a user's explicit opt-out after later profile edits. Corrected the SQL test's migration prerequisites.
- Upload hardening: replaced catalog SVG acceptance with raster-only JPEG/PNG/WebP validation at the server boundary; updated both admin file pickers and upload documentation. Existing stored SVG assets are not modified. Catalog, announcement and community-guide raw upload bodies are now streamed with a hard byte cap rather than fully buffered before checking size.
- Edge request hardening: added a shared bounded JSON reader and applied it to AI Coach, avatar, scoreboard OCR, hero videos, Pro Stats, Game Fetch and push webhook handlers. Added a bounded text reader to the Discord-link proxy. Avatar's raw JSON cap is 1.5 MB so a maximum-size base64 profile cover remains supported.
- Proxy resource controls: public PostgREST reads now receive a safe default row cap (1,000; 200 for guides), excessive explicit limits are rejected, and public response bodies are capped at 4 MB in the Worker and Vercel fallback. The Worker /sb-rest anonymous-public read path also applies row/response caps. Cloudflare cache-purge JSON bodies are bounded.
- AI Coach: added a 45-second upstream timeout; page context is capped before quota/provider work; published guide text is explicitly marked as untrusted reference data and the system prompt tells the model not to follow embedded instructions.
- UX/accessibility: Profile fields now have associated labels; Profile saves no longer depend on the optional Find Your Friend preference read succeeding. Contact links have a named group. Shared Modal and MobileDrawer now move focus, trap Tab, handle Escape and restore focus; DatePicker's popover dialog is named. Find Your Friend, Profile, Player Profile, Game Data and Admin Hub tab controls have roving focus/arrow/Home/End behavior and labelled panels. FilterChip-based selectors in CounterPick, Combos, DraftAssistant, Learn, MacroPlanner and ItemBuild are correctly represented as toggle groups rather than tablists.
- Error-state correctness: Macro local storage read failures no longer look like an empty library; Favorites exposes read errors/retry and reports hero-catalog failures; follow/follower/handle reads now propagate errors to UI retry/error states; Admin Game Data mutation busy state always clears in finally.
- SEO: removed authenticated /find-friend from the sitemap and added a robots disallow rule with regression tests.
- Added bounded-request, public proxy row/response-cap and streaming upload tests. Updated the relevant English i18n packs and docs.

### Validation and remaining work

- Vercel Preview build for commit fa3e3e7 failed on a JSX closing-tag error in src/pages/FindFriend.tsx. That duplicate closing block was removed in later commits (8c029fd and subsequent tab-panel correction), but Vercel has not produced a new deployment for the later branch head. Do not treat the latest branch head as build-verified.
- GitHub Actions returned no workflow run for the current audit head. Tests have been added but are not yet CI-verified.
- The existing hero-video refresh uses per-isolate in-flight deduplication and cooldown; it still lacks a database-backed cross-isolate refresh lease. A safe lease requires a new migration and coordinated function deployment.
- Live Supabase settings/grants (leaked-password protection, pg_net role grants, trigger-function EXECUTE grants) and Cloudflare production zone/cache settings remain unchanged. These need controlled migration/configuration changes and post-change verification; this branch does not silently mutate live resources.
- The remaining long-form unsaved-change navigation guard, remaining AdminHub/AdminGameData accessibility refinements, full tab/panel QA, and browser/assistive-technology/device tests are still open.
- No production database, user data, live configuration, or deployment was changed. The audit branch and PR remain draft pending a clean build and test pass.


### Follow-up implementation — additional hardening

- Added bounded request/response handling to the admin R2 snapshot publisher and bounded the Discord-link proxy's upstream response.
- Added row-limit validation to the Worker's anonymous /sb-rest path, including duplicate limit/offset rejection, a maximum public offset, and a total query-parameter cap. Kept the Vercel fallback's query-validation code byte-for-byte synchronized with the Worker; a regression test compares the copies.
- Added a focus target and Escape-to-trigger behavior to the shared Popover; both mobile menu triggers now expose aria-expanded and aria-controls for the drawer dialog.
- Corrected the Find Your Friend opt-out SQL test to update display_name, the actual column that fires the profile eligibility trigger.
- Coach AI feedback disclosure now accurately says that page context is sent when the page supplies it, for either feedback rating.

### Deployment limit encountered

A manual Preview build request for current audit head 83a5c23f3993bc65e797c588c6f013c2c32c0395 was rejected by Vercel with HTTP 402 api-deployments-free-per-day: more than 100 deployments, retry after 24 hours. No plan/billing setting was changed and no CLI fallback was available in the working environment. The latest available Preview therefore remains the earlier failed build at fa3e3e7; later fixes have not been build-verified. Wait for the limit reset before requesting another Preview deployment.


### AI model-routing safety gate

Revalidation confirmed that the Edge Function ignored client-supplied `model` and `complex` fields, but still used client-supplied `action` and page `context` to qualify for the shared Flash quota and the special Draft model path. Added `safeRouteRequest`: browser-provided context can no longer select Flash. Complex actions temporarily use the Lite route until the Edge Function can verify the relevant context server-side. The special Draft model path is gated by the same verified Flash route. Regression tests cover forged draft/pick contexts and the explicit server-verified path.


### User-media cache and unsaved editor protection

- New avatar/profile-cover and community-guide-cover uploads now use `max-age=0, s-maxage=300, stale-while-revalidate=60` instead of a one-year immutable cache. Static catalog assets retain their long immutable cache policy. This reduces the stale-copy window after a user-media deletion; already-cached legacy objects with the old one-year policy are not globally purged by this code change.
- Build Editor and Community Guide Editor now detect unsaved form changes, show an inline status, and attach a browser `beforeunload` warning while dirty. Internal SPA route changes are not yet blocked; a router-level confirmation flow remains open.


### Additional unsaved-change coverage

Profile Editor now tracks its editable fields and warns before browser unload when there are unsaved changes; in-progress avatar/cover uploads also trigger the warning. The Build and Community Guide editors have the same unload warning, including while a cover upload is in progress. These guards do not yet intercept internal SPA navigation links; a router-level blocker remains open.
