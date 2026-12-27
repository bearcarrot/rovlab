# Cloudflare Migration — 1.8.6

## Objective

Move the production web hosting and application API delivery from Vercel to Cloudflare while preserving `rovlab.app`, Supabase Auth/Database, existing Cloudflare Workers, and R2. This branch is preparation and implementation only; it must not change production DNS, production Worker routes, Supabase schema/data, or disable Vercel.

## Current architecture (audited from `main` and branch 1.8.6)

- Frontend: React 18 + Vite 6 + TypeScript; `npm run build` emits `dist/` and runs `scripts/prerender-meta.mjs`.
- Vercel-specific production config: `vercel.json` owns host redirects, Supabase REST rewrite, share/hero SEO rewrites, SPA fallback, CSP/security headers, and cache policies.
- Vercel Edge handlers currently present:
  - `/api/sb` — bounded public Supabase read proxy and announcement/maintenance snapshots.
  - `/api/public-visitors`, `/api/public-stats`, `/api/public-sponsors` — public aggregates.
  - `/api/share-meta`, `/api/hero-meta` — crawler HTML metadata.
  - `/api/share-image` — generated social cards; imports `@vercel/og`.
  - `/api/upload`, `/api/guide-upload`, `/api/publish-data` — authenticated R2 uploads/publishing; server environment is read through `process.env`.
  - `/api/discord/link/complete` — same-origin proxy to the Discord Worker.
- Existing Cloudflare Worker `cloudflare/request-proxy` already handles `/api/sb`, `/api/public-visitors`, `/api/public-stats`, `/api/public-sponsors`, and `/sb-rest/*`. It has bounded query validation, public-read caching, private response protection, and optional Workers Cache/tag purge.
- Existing R2 bucket is used by upload and snapshot code. Supabase remains the system of record.

## Migration inventory

| Surface | Current implementation | 1.8.6 target | Status |
|---|---|---|---|
| Static SPA + hashed assets | Vite `dist/` on Vercel | Cloudflare Pages | Pages preview deployment is live; production cutover pending |
| SPA fallback / redirects | `vercel.json` | Pages default SPA fallback + `_redirects` | AI catalog redirect ported; legacy host redirects remain on Vercel; cutover pending |
| CSP, security and cache headers | `vercel.json` | Pages `_headers` + Functions middleware | Implemented with CSP/cache parity tests |
| Supabase public read proxy | Vercel fallback + existing request-proxy Worker | Keep existing Worker; browser retries direct to Supabase when Pages returns its SPA shell | Client fallback implemented; RLS/anon key preserved; live quota-failover QA pending |
| Public visitors/stats/sponsors | Vercel handlers + duplicate Worker implementations | Existing Worker + Pages-to-Vercel fallback for non-quota failures | Implemented; may be unavailable after shared Free quota is exhausted |
| Share/hero crawler metadata | Vercel Edge handlers + rewrites | Draft/Tier List Pages Functions; hero pages statically prerendered at build | Share Functions implemented; hero prerender requires the build anon key |
| Social image generation | `@vercel/og` / `ImageResponse` | Existing `@vercel/og` renderers in Pages Function | Function bundle passes; runtime PNG parity pending |
| Admin upload / guide upload | Vercel Edge + R2 S3 signing + Supabase JWT/RPC checks | Pages Functions with runtime bindings and shared authorization/validation | Code ported; preview writes disabled until separate preview R2 token/bucket is configured |
| Snapshot publish/rollback | Vercel Edge + R2 + caller JWT | Pages Function with runtime bindings and shared conditional writes/rollback | Code ported; preview writes disabled until separate preview R2 token/bucket is configured |
| Discord link completion | Vercel Edge proxy to Discord Worker | Pages Function proxy to Discord Worker | Code ported; live Discord callback QA pending |
| Build/prerender | Vite + Node script | Cloudflare Pages build command with build-time env | Pages build succeeds; VITE anon key still needed for DB-backed prerender and app auth |
| Analytics / Speed Insights | `@vercel/analytics`, `@vercel/speed-insights` | Remove or replace only after usage/measurement review | Vercel-coupled dependency |

## Important implementation findings

1. Do not treat this as a static-only migration. Several production features depend on Vercel Edge handlers.
2. The existing request-proxy Worker is not a complete replacement for all `/api/*` routes. It currently handles only the five route families listed above.
3. The current Worker `wrangler.toml` intentionally has no production routes. Route attachment must remain a separate, explicitly approved cutover step.
4. `/api/share-image` now runs from a Pages Function using the existing `@vercel/og` renderers. Keep the dependency and Vercel handler until PNG output is verified on preview.
5. Upload and publishing handlers are now Pages Function adapters using runtime bindings/secrets. Preview intentionally has blank R2 bindings; production R2 credentials are not committed to the repository.
6. Keep the existing Supabase JWT/RLS authorization model. Do not introduce a service-role key into browser or public Worker code.
7. Preserve the `/sb-rest/*` path and current bounded-query/cache protections. Do not add a broad uncached Supabase proxy.
8. Keep Vercel deployment active as rollback until the Cloudflare preview, production smoke tests, OAuth callbacks, crawler metadata, and uploads all pass.
9. **Shared Free-tier quota:** Cloudflare Workers and Pages Functions share the 100,000 requests/day Free allowance. A Pages Function cannot be relied on as an independent fallback after the Worker quota is exhausted. Core `/api/sb` and `/sb-rest/*` paths are therefore excluded from Pages Functions; the browser detects the Pages SPA HTML shell and retries directly against Supabase with the existing anon key/RLS. Reads also retry on 429/5xx; writes retry only when the HTML shell proves the proxy never handled them. Non-core public aggregates may still fail at quota exhaustion. Before cutover, either add a DNS-only Vercel API fallback for those routes, budget for Workers Paid, or consciously accept the Free-tier failure behavior.

## Planned phases

### Phase A — inventory and compatibility
- [x] Create isolated `1.8.6` branch from `main`.
- [x] Inventory Vercel routes, Worker routes, build config, and key dependencies.
- [ ] Verify every frontend call site for `/api/*`, `/sb-rest/*`, and absolute Vercel URLs.
- [x] Confirm the existing request-proxy Worker only covers `/api/sb`, `/api/public-visitors`, `/api/public-stats`, `/api/public-sponsors`, and `/sb-rest/*`; remaining API handlers need migration.
- [x] Confirm the request-proxy Worker route uses fail-open so traffic reaches the Pages origin when its limit is exceeded; core Supabase requests then use the browser's direct fallback because Pages Functions share the same quota.
- [x] Inspect deployment workflows and required build-time/runtime environment variables.
- [x] Add parity tests for the Cloudflare Pages security/CSP and static cache headers, route selection, API fallback allowlist, and direct Supabase fallback behavior. Live end-to-end parity QA remains pending.
- [ ] Decide how to handle non-core API requests when the shared Workers/Pages Functions Free quota is exhausted (DNS-only Vercel API fallback or Workers Paid).

### Phase B — Cloudflare static hosting
- [x] Add Pages-compatible build/output configuration without changing production DNS.
- [x] Port redirects, SPA fallback, security headers, and cache rules with parity tests.
  - [x] Add `public/_headers` for the existing CSP/security policy, no-store HTML/dynamic paths, immutable `/assets/*` and `/v1/*`, and one-day root image caching.
  - [x] Add automated parity tests comparing the Pages CSP with `vercel.json` and checking cache rules.
  - [x] Add `functions/_middleware.ts` to apply the same security headers to Pages Function responses.
  - [x] Add `public/_routes.json` so only Draft/Tier List dynamic SEO, explicit write routes, and non-core public aggregates invoke Pages Functions; hero pages use static prerender and core Supabase proxy paths stay outside the Functions runtime.
    - [x] Port `/ai-catalog.json` to `public/_redirects`; legacy host redirects remain on the Vercel aliases and are not part of the Pages custom-domain cutover.
- [x] Validate the Vite build and Pages preview deployment.
- [ ] Set Pages project **Settings → Runtime → Fail open / closed** to **Fail open** so static assets remain available when the shared Functions quota is exhausted.
- [ ] Validate DB-backed prerender after `VITE_SUPABASE_ANON_KEY` is configured.

### Phase C — Worker API parity
- [x] Port the required API routes to Pages Functions while preserving the existing request-proxy Worker.
  - [x] Port `/api/upload`, `/api/guide-upload`, and `/api/publish-data` to Pages Functions using environment bindings and existing shared authorization/validation logic.
  - [x] Port `/api/discord/link/complete` to a Pages Function while retaining the Discord Worker as the one-time-token authority.
- [x] Port SEO metadata and social image generation.
  - [x] Port Draft and Tier List dynamic metadata routes with the existing share resolver and Supabase RLS behavior.
  - [x] Use existing build-time hero prerender for `/heroes/:slug` rather than invoking a Pages Function on every hero page view.
  - [x] Port `/api/share-image` to a Pages Function using the existing `@vercel/og` renderers; PNG output still needs runtime preview verification.
- [x] Port upload and publish/rollback handlers using bindings and secrets.
- [x] Port Discord link proxy.
- [x] Keep existing public proxy limits, JWT checks, R2 key constraints, and error behavior by reusing the existing shared handlers and request-proxy Worker.
- [x] Add a controlled Vercel-origin fallback for non-core public aggregate routes.
- [x] Exclude `/api/sb` and `/sb-rest/*` from Pages Functions and add client-side direct Supabase fallback for safe reads and unmistakable Pages SPA HTML responses.

### Phase D — verification and cutover
- [x] Run typecheck, unit tests, Python checks, Vite build, and Pages Functions bundler through GitHub Actions.
- [ ] Run authenticated Pages preview smoke tests and Worker fallback tests against the live preview.
- [ ] Test login, Google OAuth callback, all feature routes, admin uploads, community guide uploads, publish/rollback, Discord linking, and LINE/Discord share previews.
- [ ] Confirm CSP, cache headers, robots/sitemap, canonical URLs, and OG metadata.
- [ ] Cut over DNS/Worker routes only after explicit approval and a documented rollback path.

## Non-goals

- No Supabase migration or schema change as part of hosting cutover.
- No redesign or feature behavior changes.
- No production DNS or route changes in this preparation phase.
- No disabling/deleting the Vercel project until the Cloudflare deployment is proven stable.


## 1.8.6 implementation log

- Added Cloudflare Pages static response headers in `public/_headers`. The CSP value is copied exactly from the current Vercel policy; this avoids changing the current allowlist during the hosting move.
- Added `tests/security/cloudflarePagesHeaders.test.ts` to catch CSP drift and accidental cache-policy regressions.
- The header rules do not configure DNS, Pages project settings, Worker routes, or API rewrites. Cloudflare Pages Functions responses must set their own security/cache headers; static `_headers` rules do not replace runtime response headers.
- `public/_routes.json` invokes Functions only for explicit write routes, public aggregate routes, and dynamic SEO. Core `/api/sb` and `/sb-rest/*` are excluded so the browser can fall back directly to Supabase without consuming another Functions request.


### Implementation progress — current branch state

- Cloudflare Pages project `rovlab-pages` is created and connected to GitHub. Root `wrangler.toml` is the Pages config; `main` remains the production branch and `1.8.6` is preview-only. No custom domain is attached.
- Pages Functions now exist for admin uploads, Community Guide uploads, snapshot publish/rollback, Discord link completion, Draft/Tier List metadata, and social image generation. Hero SEO is served from build-time static prerender to avoid a Function invocation on every hero view.
- `functions/_middleware.ts` and `public/_headers` preserve the existing security policy. Tests compare both CSP copies against `vercel.json`.
- `public/_routes.json` scopes Functions to explicit write routes, non-core public aggregates, and dynamic SEO. Static assets and core Supabase proxy paths remain outside Pages Functions to avoid consuming the shared Workers quota.
- The branch has a live Pages preview at `https://1-8-6.rovlab-pages.pages.dev` and draft PR #591. TypeScript checks, Node tests, Python checks, Vite build, Pages Functions bundler, and Android TWA build all passed on commit `a21c9af`; the Security workflow is still queued.\n- Authenticated end-to-end QA is blocked because `VITE_SUPABASE_ANON_KEY` (build) and `SUPABASE_ANON_KEY` (runtime) are not configured in Pages. Preview R2 writes remain disabled until a separate test bucket/token is configured. Pages project **Fail open** setting must still be verified manually.\n- `@vercel/og` runtime PNG parity, Supabase/Google preview redirect allowlists, and live quota-failover behavior remain unverified. No custom domain, DNS cutover, Worker route change, Supabase schema/data migration, or production deployment has been performed by this branch.


## Worker Free-tier fallback design

- Cloudflare Pages project: `rovlab-pages`, production branch remains `main`, preview branch is `1.8.6`, and the only attached domain is its `pages.dev` hostname. No `rovlab.app` DNS/custom-domain change has been made.
- Vercel project has a dedicated `rovlab-origin.vercel.app` production alias that is not covered by the legacy host redirects. Pages `VERCEL_FALLBACK_ORIGIN` is configured to this alias in Preview and Production.
- Pages API fallback forwards only the non-core public aggregate endpoints to this dedicated Vercel origin. The fallback origin is validated against a strict host allowlist and same-site redirect loops are blocked.
- Production Worker routes remain attached before Pages and continue to handle normal traffic. Because Pages Functions share the same Free daily quota, they cannot guarantee Vercel fallback after that quota is exhausted. Core Supabase reads/writes instead bypass the proxy and retry directly against Supabase when the Pages SPA shell is returned.
- Pages Functions share the Workers Free daily 100k request allowance; they do not provide a second independent 100k fallback pool. Monitor combined usage and decide the non-core API fallback before cutover.
