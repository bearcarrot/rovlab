-- Replace the public profile's preferred Role concept with actual RoV Lanes.
-- Keep preferred_roles and the original RPC for old clients during rollout.
-- The new column is backfilled once; clearing preferred_lanes later will not be overwritten.

alter table public.profiles
  add column if not exists preferred_lanes text[];

update public.profiles p
set preferred_lanes = coalesce((
  select array_agg(distinct lane order by lane)
  from unnest(coalesce(p.preferred_roles, '{}'::text[])) as old_role(role)
  cross join lateral unnest(
    case lower(old_role.role)
      when 'assassin' then array['jungle']::text[]
      when 'fighter' then array['slayer']::text[]
      when 'mage' then array['mid']::text[]
      when 'carry' then array['abyssal']::text[]
      when 'support' then array['roaming']::text[]
      when 'tank' then array['roaming']::text[]
      else '{}'::text[]
    end
  ) as mapped(lane)
), '{}'::text[])
where p.preferred_lanes is null;

alter table public.profiles
  alter column preferred_lanes set default '{}'::text[],
  alter column preferred_lanes set not null;

alter table public.profiles
  add constraint profiles_preferred_lanes_valid
  check (preferred_lanes <@ array['slayer','jungle','mid','abyssal','roaming']::text[]);

-- New RPC avoids changing the return type of get_public_profile, which remains available
-- to clients running the previous app version.
create or replace function public.get_public_profile_v2(p_id uuid)
returns table(
  id uuid,
  handle text,
  display_name text,
  avatar_url text,
  bio text,
  preferred_roles text[],
  preferred_lanes text[],
  preferred_heroes uuid[],
  game_name text,
  contact text,
  contact_links jsonb,
  created_at timestamptz,
  verified_category text,
  verified_rank text,
  rank_code text,
  verified_rank_expires_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select
    p.id,
    p.handle,
    p.display_name,
    p.avatar_url,
    p.bio,
    p.preferred_roles,
    p.preferred_lanes,
    p.preferred_heroes,
    case when (select auth.uid()) is not null then p.game_name else null end,
    case when (select auth.uid()) is not null then p.contact else null end,
    case when (select auth.uid()) is not null then p.contact_links else '[]'::jsonb end,
    p.created_at,
    p.verified_category,
    case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
    p.rank_code,
    p.verified_rank_expires_at
  from public.profiles p
  where p.id = p_id;
$$;

revoke all on function public.get_public_profile_v2(uuid) from public;
grant execute on function public.get_public_profile_v2(uuid) to anon, authenticated, service_role;

-- Rollback: restore clients to get_public_profile() and the previous app bundle. Keep
-- preferred_lanes and its values
-- during rollback so any newly saved lane preferences are not lost; it can be dropped only after
-- confirming that no data needs to be retained.
