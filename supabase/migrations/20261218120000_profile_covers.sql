-- Public profile covers are stored in R2; clients never update cover_url directly.
alter table public.profiles add column if not exists cover_url text, add column if not exists cover_updated_at timestamptz;
revoke update (cover_url, cover_updated_at) on public.profiles from anon, authenticated;

drop function if exists public.get_public_profile_v2(uuid);
create function public.get_public_profile_v2(p_id uuid)
returns table (
  id uuid, handle text, display_name text, avatar_url text, cover_url text, bio text,
  preferred_roles text[], preferred_lanes text[], preferred_heroes uuid[],
  created_at timestamptz, verified_category text, verified_rank text,
  rank_code text, verified_rank_expires_at timestamptz, is_supporter boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.handle, p.display_name, p.avatar_url, p.cover_url, p.bio,
         p.preferred_roles, p.preferred_lanes, p.preferred_heroes,
         p.created_at, p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         p.rank_code, p.verified_rank_expires_at,
         exists (select 1 from public.supporters s where s.user_id = p.id)
  from public.profiles p where p.id = p_id;
$$;
revoke all on function public.get_public_profile_v2(uuid) from public;
grant execute on function public.get_public_profile_v2(uuid) to anon, authenticated;

drop function if exists public.get_friend_candidates(integer,integer,uuid);
drop function if exists private.get_friend_candidates(integer,integer,uuid);
create or replace function private.get_friend_candidates(
  p_limit integer default 10,
  p_after_score integer default null,
  p_after_id uuid default null
)
returns table (
  user_id uuid, handle text, display_name text, avatar_url text, cover_url text, bio text,
  preferred_lanes text[], preferred_heroes uuid[], rank_code text,
  verified_rank text, verified_rank_expires_at timestamptz,
  play_styles text[], play_times text[], voice_preference text, compatibility_score integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rank text;
  v_lanes text[];
  v_heroes uuid[];
  v_pref public.friend_preferences%rowtype;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  select case when p.verified_rank_expires_at > now() then coalesce(p.verified_rank, p.rank_code) else p.rank_code end,
         coalesce(p.preferred_lanes, '{}'),
         coalesce(p.preferred_heroes, '{}')
    into v_rank, v_lanes, v_heroes
    from public.profiles p where p.id = v_uid and p.account_status = 'active';
  if not found then raise exception 'PROFILE_UNAVAILABLE'; end if;
  select * into v_pref from public.friend_preferences f where f.user_id = v_uid;
  if not found or not v_pref.is_discoverable then raise exception 'DISCOVERY_DISABLED'; end if;

  return query
  with ranked as (
    select p.id, p.handle, p.display_name, p.avatar_url, p.cover_url, p.bio,
      coalesce(p.preferred_lanes, '{}') as lanes, coalesce(p.preferred_heroes, '{}') as heroes,
      coalesce(f.play_styles, '{}') as styles, coalesce(f.play_times, '{}') as times, f.voice_preference as voice_value,
      case when p.verified_rank_expires_at > now() then coalesce(p.verified_rank, p.rank_code) else p.rank_code end as rank_value,
      case when p.verified_rank_expires_at > now() then p.verified_rank else null end as verified_value,
      p.verified_rank_expires_at as verified_expires,
      (
        (case when v_rank is not null and v_rank = case when p.verified_rank_expires_at > now() then coalesce(p.verified_rank, p.rank_code) else p.rank_code end then 30 else 0 end) +
        (case when cardinality(v_lanes) > 0 and coalesce(p.preferred_lanes, '{}') && v_lanes then 30 else 0 end) +
        (case when cardinality(v_pref.play_times) > 0 and coalesce(f.play_times, '{}') && v_pref.play_times then 20 else 0 end) +
        (case when cardinality(v_pref.play_styles) > 0 and coalesce(f.play_styles, '{}') && v_pref.play_styles then 15 else 0 end) +
        (case when cardinality(v_heroes) > 0 and coalesce(p.preferred_heroes, '{}') && v_heroes then 5 else 0 end)
      )::integer as score
    from public.profiles p
    join public.friend_preferences f on f.user_id = p.id and f.is_discoverable
    where p.id <> v_uid and p.account_status = 'active'
      and nullif(btrim(p.display_name), '') is not null
      and not exists (select 1 from public.friend_swipes s where s.actor_id = v_uid and s.target_id = p.id)
      and not exists (select 1 from public.friend_swipes s where s.actor_id = p.id and s.target_id = v_uid and s.action = 'pass')
      and not exists (select 1 from public.friend_blocks b where (b.blocker_id = v_uid and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = v_uid))
      and not exists (select 1 from public.friend_matches m where m.user_low = least(v_uid, p.id) and m.user_high = greatest(v_uid, p.id))
      and (cardinality(v_pref.preferred_ranks) = 0 or
        (case when p.verified_rank_expires_at > now() then coalesce(p.verified_rank, p.rank_code) else p.rank_code end) = any(v_pref.preferred_ranks))
      and (cardinality(v_pref.preferred_lanes) = 0 or coalesce(p.preferred_lanes, '{}') && v_pref.preferred_lanes)
      and (cardinality(coalesce(f.preferred_ranks, '{}')) = 0 or v_rank = any(f.preferred_ranks))
      and (cardinality(coalesce(f.preferred_lanes, '{}')) = 0 or coalesce(f.preferred_lanes, '{}') && v_lanes)
      and (v_pref.voice_preference = 'any' or f.voice_preference = 'any' or f.voice_preference = v_pref.voice_preference)
  )
  select r.id, r.handle, r.display_name, r.avatar_url, r.cover_url, r.bio, r.lanes, r.heroes,
         r.rank_value, r.verified_value, r.verified_expires, r.styles, r.times, r.voice_value, r.score
  from ranked r
  where (p_after_score is null or r.score < p_after_score or (r.score = p_after_score and r.id > p_after_id))
  order by r.score desc, r.id asc
  limit least(greatest(coalesce(p_limit, 10), 1), 10);
end;
$$;


create function public.get_friend_candidates(p_limit integer default 10,p_after_score integer default null,p_after_id uuid default null)
returns table(user_id uuid,handle text,display_name text,avatar_url text,cover_url text,bio text,preferred_lanes text[],preferred_heroes uuid[],rank_code text,verified_rank text,verified_rank_expires_at timestamptz,play_styles text[],play_times text[],voice_preference text,compatibility_score integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_friend_candidates($1,$2,$3) $$;
revoke all on function private.get_friend_candidates(integer,integer,uuid) from public, anon;
grant execute on function private.get_friend_candidates(integer,integer,uuid) to authenticated;
revoke all on function public.get_friend_candidates(integer,integer,uuid) from public, anon;
grant execute on function public.get_friend_candidates(integer,integer,uuid) to authenticated;

-- Per-user daily upload budget for cover moderation (10 attempts/day). The atomic upsert
-- prevents concurrent requests from bypassing the limit; only the Edge Function service role can claim a slot.
create table if not exists private.profile_cover_upload_limits (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  window_start date not null,
  upload_count integer not null check (upload_count between 1 and 10)
);
revoke all on table private.profile_cover_upload_limits from public, anon, authenticated;

create or replace function public.claim_profile_cover_upload(p_user_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $
declare v_count integer;
begin
  if p_user_id is null then return false; end if;
  insert into private.profile_cover_upload_limits(user_id, window_start, upload_count)
  values (p_user_id, current_date, 1)
  on conflict (user_id) do update set
    window_start = case when private.profile_cover_upload_limits.window_start < current_date then current_date else private.profile_cover_upload_limits.window_start end,
    upload_count = case when private.profile_cover_upload_limits.window_start < current_date then 1 else private.profile_cover_upload_limits.upload_count + 1 end
  where private.profile_cover_upload_limits.window_start < current_date
     or private.profile_cover_upload_limits.upload_count < 10
  returning upload_count into v_count;
  return v_count is not null;
end;
$;
revoke all on function public.claim_profile_cover_upload(uuid) from public, anon, authenticated;
grant execute on function public.claim_profile_cover_upload(uuid) to service_role;

notify pgrst, 'reload schema';
