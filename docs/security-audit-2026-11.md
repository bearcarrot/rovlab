# RoV LAB security audit — 2026-11-10

## Scope and safety

Read-only audit of the GitHub repository and the connected Supabase project.
The audit and these pull requests do not apply migrations, change Auth settings,
deploy Edge Functions, or modify production data.

## Database findings

- 72 tables were found in the `public` schema; all 72 have RLS enabled.
- Six tables have RLS enabled and no policies: `coach_feedback`,
  `contact_messages`, `hero_video_cache`, `rank_verification_usage`,
  `rank_verification_usage_global`, and `site_maintenance`. They remain
  inaccessible through direct API table access; do not add broad policies.
- 100 `SECURITY DEFINER` functions exist in `public`. Some are intentionally
  callable RPCs (public read helpers, user actions, and admin RPCs); changing
  all of them to `SECURITY INVOKER` or revoking all client execution would
  break the application.
- All 33 public trigger functions were executable by API roles despite only
  being needed by database triggers. The 8 SECURITY DEFINER functions using
  `search_path=public` were also identified and are pinned to an empty path. Phase 1 revokes direct execution from
  `PUBLIC`, `anon`, `authenticated`, and `service_role` for trigger
  functions, while preserving trigger execution.
- Phase 1 also pins the remaining `SECURITY DEFINER` functions that used
  `search_path=public` to an empty search path. Their inspected table/function
  references are schema-qualified.
- Supabase Advisor reports `pg_net` installed in `public`. Moving an
  extension can affect dependencies, so this is deferred for a dependency
  inventory and a separate migration.
- Supabase Advisor reports GraphQL schema visibility for tables granted to
  `anon` and `authenticated`. This is an exposure-surface warning, not proof
  that protected rows are readable: RLS still applies. Do not bulk-revoke
  these grants because public game and Community reads depend on API access.
- Supabase Auth Leaked Password Protection is disabled. This is a project Auth
  setting, not a repository migration; enable it separately after reviewing
  the user-facing password policy.


- Focused policy review: `admin_users` and `rank_verification_requests`
  explicitly deny client access; `profiles`, `favorites`, and
  `notifications` are owner-scoped; Community content filters hidden rows and
  allows owners/admins to see their own content; user activity is owner-insert
  and admin-read. `follows` has an explicit public-read policy, so confirm
  that public discoverability of the follow graph is intentional.

## API and Edge Function changes

- Eight tracked Edge Functions now use the shared exact-origin CORS wrapper.
- Default origins are `https://rovlab.app`, `https://www.rovlab.app`,
  legacy `https://rovlab.vercel.app`, and local Vite origins.
- Additional preview origins must be explicitly configured through the
  `CORS_ALLOWED_ORIGINS` Edge Function secret as a comma-separated list of
  exact origins.
- The wrapper limits methods per endpoint, rejects unapproved browser origins,
  and adds `Vary: Origin`. Existing JWT, role, ownership, and quota checks stay
  in each handler; CORS is not authentication.
- The deployed legacy Edge Function `make-server-b2992ca8` is not tracked in
  this repository and is not changed by Phase 2. Its source must be brought
  under version control before it can be safely hardened here.


- Vercel share/hero metadata handlers previously fetched `/index.html` from the
  request-derived origin. Phase 2 pins this fetch to the fixed `SITE` origin
  and restricts the handlers to GET/HEAD; share-image rendering is GET-only.
- Admin uploads and guide-cover uploads validate MIME signatures and enforce
  byte limits (4 MB / 2 MB respectively). The guide upload route has no
  per-user rate/quota limit yet; add one only after selecting a low-overhead
  enforcement mechanism.
- The admin catalog upload path still accepts SVG through a regex-based
  blocklist. It blocks common script/event vectors, but is not equivalent to a
  standards-compliant SVG sanitizer. Audit existing SVG assets and choose
  between a strict element/attribute allowlist and a trusted sanitizer before
  expanding SVG upload access.

## CI / automation

- Phase 3 adds a weekly and PR-triggered npm vulnerability audit.
- Phase 3 adds Gitleaks scanning across the full Git history.
- Existing CI action references are upgraded to current Node 24-compatible
  major versions; the application build continues to use Node 22.

## Before applying / deploying

1. Review the Phase 1 migration and run `supabase/tests/security_hardening.sql`
   against a staging database after applying the migration there.
2. Confirm the exact preview origins used by the team and configure
   `CORS_ALLOWED_ORIGINS` where needed before deploying Phase 2 Edge Functions.
3. Enable Leaked Password Protection in Supabase Auth settings.
4. Review the `pg_net` extension dependency graph before moving its schema.
5. Review GraphQL exposure warnings table-by-table; preserve required public
   reads and RLS boundaries.

No migration or Edge Function deployment is performed by these PRs.

## Dependency audit result (initial run)

The security workflow reports **7 dependency advisories: 6 moderate and
1 high**:

- `vite` `<=6.4.3` — **high**; npm's suggested fix is Vite `8.3.7`, a major upgrade.
- `esbuild` `<=0.24.2` — moderate; pulled in by Vite.
- `react-router-dom` / `react-router` through `7.17.0` — moderate; npm's
  suggested fix is React Router `7.18.5`, a major upgrade.
- `@vercel/og` through `1.0.2` / `satori` through `0.33.4` — moderate; npm's
  suggested fix is `@vercel/og 1.0.3`, a major upgrade.
- `postcss-selector-parser` below `6.1.5` — moderate; npm reports a non-major
  fix path.

Do not run `npm audit fix --force` automatically. Vite, React Router, and
@vercel/og upgrades need compatibility changes and build/route/OG regression
tests. The security workflow intentionally remains failing while the high
Vite advisory exists; use the JSON summary in its logs to review all affected
versions before preparing a dedicated dependency-upgrade change.

## Dependency remediation in this PR

The initial audit run identified seven advisories. The PR now updates the
affected direct dependencies to patched compatible release lines:

- `vite` → `^6.4.5` (patched Vite 6 line; avoids a Vite 8 major migration).
- `react-router-dom` → `^7.18.5` (patched release; the app uses Declarative
  Mode / BrowserRouter APIs, which remain supported).
- `@vercel/og` → `1.0.1` (the npm audit remediation target; existing
  ImageResponse API usage is retained).
- npm overrides pin `satori` to `0.33.5`, `fflate` to `0.7.5`, and
  `postcss-selector-parser` to `6.1.5` to resolve the affected transitive ranges.

The CI audit is the final source of truth for the resolved transitive versions.
Do not treat this remediation as complete until the new npm audit run reports
no High or Critical advisories and typecheck, tests, and production build pass.
