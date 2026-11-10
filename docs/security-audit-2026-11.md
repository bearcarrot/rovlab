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
- Several trigger functions were also executable by API roles despite only
  being needed by database triggers. Phase 1 revokes direct execution from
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
