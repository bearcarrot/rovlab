-- Include the public handle in the existing public profile RPC.
-- Drop first because adding a TABLE return column changes the function return type.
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
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.handle, p.display_name, p.avatar_url, p.bio, p.preferred_roles, p.preferred_heroes,
         case when auth.uid() is not null then p.game_name end,
         case when auth.uid() is not null then p.contact end,
         p.created_at
  from public.profiles p
  where p.id = p_id;
$$;

revoke all on function public.get_public_profile(uuid) from public;
grant execute on function public.get_public_profile(uuid) to anon, authenticated;
