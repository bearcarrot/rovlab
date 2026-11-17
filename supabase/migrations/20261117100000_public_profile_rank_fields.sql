-- Restore all public profile fields required by the shared profile renderer.
-- Keep rank metadata public, while personal game/contact details remain signed-in only.
drop function if exists public.get_public_profile(uuid);

create function public.get_public_profile(p_id uuid)
returns table (
  id uuid,
  handle text,
  display_name text,
  avatar_url text,
  bio text,
  preferred_roles text[],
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
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id,
    p.handle,
    p.display_name,
    p.avatar_url,
    p.bio,
    p.preferred_roles,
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

revoke all on function public.get_public_profile(uuid) from public;
grant execute on function public.get_public_profile(uuid) to anon, authenticated;
