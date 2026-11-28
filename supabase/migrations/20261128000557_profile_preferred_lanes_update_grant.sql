-- Applied to production 2026-11-28 (version 20261128000557).
-- Fix: saving the profile fails with "permission denied for table profiles" for every user.
--
-- public.profiles uses column-level UPDATE grants (20260930_profiles_public_and_avatars.sql). v1.1.0 added
-- preferred_lanes (20261121030000_profile_preferred_lanes.sql) and the client sends it in updateProfile(), but the
-- column was never granted to `authenticated`. PostgreSQL rejects the whole UPDATE when any listed column is not
-- updatable, so display name, bio, game name, contact links and favorite heroes could not be saved either.
--
-- Additive and narrow: only this column. RLS ("own profile update": auth.uid() = id) still limits rows to the
-- user's own profile, and the CHECK profiles_preferred_lanes_valid still limits values to the five lane codes.
grant update (preferred_lanes) on public.profiles to authenticated;

-- handle: production already grants it (checked 2026-11-28: has_column_privilege = true), but no migration in this
-- repo does, so a fresh database could not change usernames. Recording it here is a no-op in production.
grant update (handle) on public.profiles to authenticated;

-- Rollback: revoke update (preferred_lanes) on public.profiles from authenticated;
-- (do not revoke handle: username changes depend on it)
