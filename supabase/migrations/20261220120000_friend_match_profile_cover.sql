-- Include the profile cover in active Match results so the Match card can reuse
-- the same visual profile header as Discover without an extra profile request.
drop function if exists public.get_friend_matches();
drop function if exists private.get_friend_matches();

create function private.get_friend_matches()
returns table (
  match_id uuid, matched_at timestamptz, user_id uuid, handle text,
  display_name text, avatar_url text, cover_url text, rank_code text, verified_rank text,
  preferred_lanes text[], preferred_heroes uuid[], game_name text, contact_links jsonb,
  play_styles text[], play_times text[], voice_preference text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.account_status = 'active') then raise exception 'PROFILE_UNAVAILABLE'; end if;
  return query
  select m.id, m.matched_at, p.id, p.handle, p.display_name, p.avatar_url, p.cover_url,
    case when p.verified_rank_expires_at > now() then coalesce(p.verified_rank, p.rank_code) else p.rank_code end,
    case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
    coalesce(p.preferred_lanes, '{}'), coalesce(p.preferred_heroes, '{}'),
    p.game_name, coalesce(p.contact_links, '[]'::jsonb),
    coalesce(f.play_styles, '{}'), coalesce(f.play_times, '{}'), coalesce(f.voice_preference, 'any')
  from public.friend_matches m
  join public.profiles p on p.id = case when m.user_low = v_uid then m.user_high else m.user_low end
  left join public.friend_preferences f on f.user_id = p.id
  where (m.user_low = v_uid or m.user_high = v_uid) and m.status = 'active'
    and p.account_status = 'active'
    and not exists (select 1 from public.friend_blocks b where (b.blocker_id = v_uid and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = v_uid))
  order by m.matched_at desc;
end;
$$;

revoke all on function private.get_friend_matches() from public, anon;
grant execute on function private.get_friend_matches() to authenticated;

create function public.get_friend_matches()
returns table(match_id uuid,matched_at timestamptz,user_id uuid,handle text,display_name text,avatar_url text,cover_url text,rank_code text,verified_rank text,preferred_lanes text[],preferred_heroes uuid[],game_name text,contact_links jsonb,play_styles text[],play_times text[],voice_preference text)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_friend_matches() $$;

revoke all on function public.get_friend_matches() from public, anon;
grant execute on function public.get_friend_matches() to authenticated;
