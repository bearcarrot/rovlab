# Find Your Friend — Production Migration Runbook

**Migration:** `20261217000000_find_your_friend.sql`  
**Project:** RoV LAB production (`mttcdaiwuasnkqlxbeqs`)  
**Status:** Applied to Production on 2026-12-17; transactional SQL checks passed and rolled back.

## Scope and impact

- Creates the `private` schema if missing and five `friend_*` tables.
- Adds private implementations and authenticated RPC wrappers for preferences, discovery, swipes, matches, blocking, unmatching, and reports.
- Adds admin-only report moderation RPCs.
- Replaces `get_public_profile(uuid)` and `get_public_profile_v2(uuid)` with compatible public-profile fields that omit `game_name`, `contact`, and `contact_links`.
- Does not backfill or update existing profile rows.
- Existing public profile RPCs remain callable anonymously for non-sensitive profile information. Friend discovery and contact RPCs are authenticated-only.
- Private implementation functions explicitly revoke default `PUBLIC` and `anon` execution; authenticated access is granted explicitly.

## Pre-apply checklist

1. Confirm the migration version is absent from Supabase migration history.
2. Confirm `friend_preferences`, `friend_swipes`, `friend_matches`, `friend_blocks`, and `friend_reports` do not already exist.
3. Confirm the current definitions of both public profile RPCs and check for dependent database objects.
4. Review the exact branch/PR migration file and ensure it matches the intended release.
5. Apply the migration once through the Supabase migration workflow. Do not manually run fragments.
6. Verify migration history, table existence, RLS, grants, RPC signatures, and PostgREST schema reload.
7. Run `supabase/tests/find_your_friend.sql` only after the migration succeeds.

## Production-safe SQL test

The test file is designed for one complete execution as a single SQL batch using the Supabase SQL Editor with the `postgres` role.

- It generates fresh UUIDs and unique `example.invalid` email addresses.
- It inserts synthetic auth users; the existing auth trigger creates their profiles inside the same transaction.
- It creates a synthetic admin row only for the generated test account.
- It exercises anonymous restrictions, authenticated table restrictions, mutual Like, contact access, unmatch, block revocation, report privacy, and admin moderation.
- It ends with an explicit `ROLLBACK`, so test accounts, trigger-created profiles, admin rows, friend rows, and helper objects are not committed.
- It is a transactional smoke/security test, not a load test; rate-limit saturation, concurrent swipe races, and real-device UI behavior still require separate controlled validation.
- If an assertion errors, the transaction is aborted. Run `ROLLBACK;` in that SQL session before retrying.
- Do not run the test as a separate sequence of independently committed statements.

## Rollback policy

### Application/UI failure after a successful migration

1. Roll back or disable the application release/feature route.
2. Leave the `friend_*` tables and records in place.
3. Keep the hardened public profile RPC definitions in place.
4. Investigate and ship a forward fix; re-enable the feature only after verification.

### Database failure

- Do not blindly drop the five `friend_*` tables. They may contain user preferences, swipe history, active or ended matches, blocks, and safety reports.
- Do not restore the previous public profile RPC bodies if they return game identity or contact fields to arbitrary signed-in users.
- Inspect migration history and actual database state first. If the migration completed, prefer a corrective migration.
- If schema removal is unavoidable, export and reconcile all friend data first, then prepare a separately reviewed rollback that preserves data and the public-profile privacy hardening.
- Never treat a frontend rollback as a database rollback.

## Current production observations

At preparation time, production had no `friend_*` tables or friend RPCs, and migration version `20261217000000` was absent. The existing public profile RPCs returned game/contact fields more broadly than the new design allows. The migration intentionally closes that exposure while preserving public profile display fields.

## Apply result (2026-12-17)

- Supabase migration history records `20261217132427 / find_your_friend`.
- All five `friend_*` tables exist with RLS enabled; anon and authenticated have no direct SELECT grants.
- Private implementation functions have fixed empty search paths; anon has no EXECUTE, authenticated has explicit EXECUTE. Public RPC wrappers are invoker-security and authenticated-only.
- The production-safe SQL test passed. Its transaction rolled back all synthetic users, profiles, admin rows, friend rows, and helper schema; post-test checks confirmed no fixtures or test rows remain.
- The two public profile RPCs now omit game name and contact fields.
- The migration was applied, but the application PR remains unmerged and no production app deployment was initiated as part of this database operation.
