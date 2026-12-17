-- Find Your Friend (1.8.0)
-- Privacy-first one-to-one player discovery. No chat, presence, realtime, GPS or background jobs.
-- All writes and private reads go through narrowly-scoped RPCs. Tables have no client grants.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.friend_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  is_discoverable boolean not null default false,
  preferred_ranks text[] not null default '{}',
  preferred_lanes text[] not null default '{}',
  play_styles text[] not null default '{}',
  play_times text[] not null default '{}',
  voice_preference text not null default 'any'
    check (voice_preference in ('any', 'voice', 'no_voice')),
  updated_at timestamptz not null default now(),
  check (cardinality(preferred_ranks) <= 12),
  check (cardinality(preferred_lanes) <= 5),
  check (cardinality(play_styles) <= 6),
  check (cardinality(play_times) <= 6),
  check (preferred_ranks <@ array['bronze','sliver','gold','platinum','diamond','commander','conqueror','overlord_conqueror','supreme','immortal','glorious_ruler']::text[]),
  check (preferred_lanes <@ array['slayer','jungle','mid','abyssal','roaming']::text[]),
  check (play_styles <@ array['casual','competitive','learning']::text[]),
  check (play_times <@ array['morning','afternoon','evening','late_night']::text[])
);

create table if not exists public.friend_swipes (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in ('like', 'pass')),
  created_at timestamptz not null default now(),
  constraint friend_swipes_not_self check (actor_id <> target_id),
  constraint friend_swipes_unique_pair unique (actor_id, target_id)
);
create index if not exists friend_preferences_discoverable_idx on public.friend_preferences(updated_at desc) where is_discoverable;

create index if not exists friend_swipes_actor_created_idx
  on public.friend_swipes(actor_id, created_at desc);
create index if not exists friend_swipes_target_action_idx
  on public.friend_swipes(target_id, action, actor_id);

create table if not exists public.friend_matches (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'unmatched')),
  matched_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint friend_matches_canonical_pair check (user_low < user_high),
  constraint friend_matches_unique_pair unique (user_low, user_high)
);
create index if not exists friend_matches_low_status_idx on public.friend_matches(user_low, status, matched_at desc);
create index if not exists friend_matches_high_status_idx on public.friend_matches(user_high, status, matched_at desc);

create table if not exists public.friend_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint friend_blocks_not_self check (blocker_id <> blocked_id),
  constraint friend_blocks_unique_pair unique (blocker_id, blocked_id)
);
create index if not exists friend_blocks_reverse_idx on public.friend_blocks(blocked_id, blocker_id);

create table if not exists public.friend_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'scam', 'other')),
  detail text check (detail is null or char_length(detail) <= 500),
  status text not null default 'new' check (status in ('new', 'reviewed', 'dismissed', 'actioned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friend_reports_not_self check (reporter_id <> reported_user_id),
  constraint friend_reports_unique_pair unique (reporter_id, reported_user_id)
);
create index if not exists friend_reports_status_created_idx on public.friend_reports(status, created_at desc);
create index if not exists friend_reports_reporter_created_idx on public.friend_reports(reporter_id, created_at desc);

alter table public.friend_preferences enable row level security;
alter table public.friend_swipes enable row level security;
alter table public.friend_matches enable row level security;
alter table public.friend_blocks enable row level security;
alter table public.friend_reports enable row level security;
revoke all on public.friend_preferences, public.friend_swipes, public.friend_matches,
  public.friend_blocks, public.friend_reports from anon, authenticated;

-- Existing public profile RPCs must never return game UID/name or contact links.
-- The old profile page may still render its contact tab, but it will no longer receive private fields.
drop function if exists public.get_public_profile(uuid);
create function public.get_public_profile(p_id uuid)
returns table (
  id uuid, handle text, display_name text, avatar_url text, bio text,
  preferred_roles text[], preferred_heroes uuid[], created_at timestamptz,
  verified_category text, verified_rank text, rank_code text, verified_rank_expires_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.handle, p.display_name, p.avatar_url, p.bio,
         p.preferred_roles, p.preferred_heroes, p.created_at,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         p.rank_code, p.verified_rank_expires_at
  from public.profiles p
  where p.id = p_id;
$$;
revoke all on function public.get_public_profile(uuid) from public;
grant execute on function public.get_public_profile(uuid) to anon, authenticated;

drop function if exists public.get_public_profile_v2(uuid);
create function public.get_public_profile_v2(p_id uuid)
returns table (
  id uuid, handle text, display_name text, avatar_url text, bio text,
  preferred_roles text[], preferred_lanes text[], preferred_heroes uuid[],
  created_at timestamptz, verified_category text, verified_rank text,
  rank_code text, verified_rank_expires_at timestamptz, is_supporter boolean
)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.handle, p.display_name, p.avatar_url, p.bio,
         p.preferred_roles, p.preferred_lanes, p.preferred_heroes,
         p.created_at, p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         p.rank_code, p.verified_rank_expires_at,
         exists (select 1 from public.supporters s where s.user_id = p.id)
  from public.profiles p
  where p.id = p_id;
$$;
revoke all on function public.get_public_profile_v2(uuid) from public;
grant execute on function public.get_public_profile_v2(uuid) to anon, authenticated;

-- Internal RPC implementations. private is not an exposed PostgREST schema.
create or replace function private.get_friend_preferences()
returns setof public.friend_preferences
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  insert into public.friend_preferences(user_id) values (v_uid) on conflict (user_id) do nothing;
  return query select * from public.friend_preferences f where f.user_id = v_uid;
end;
$$;

create or replace function private.set_friend_preferences(
  p_is_discoverable boolean,
  p_preferred_ranks text[],
  p_preferred_lanes text[],
  p_play_styles text[],
  p_play_times text[],
  p_voice_preference text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if coalesce(cardinality(p_preferred_ranks), 0) > 12
    or coalesce(cardinality(p_preferred_lanes), 0) > 5
    or coalesce(cardinality(p_play_styles), 0) > 6
    or coalesce(cardinality(p_play_times), 0) > 6
    or coalesce(p_voice_preference, 'any') not in ('any', 'voice', 'no_voice') then
    raise exception 'INVALID_PREFERENCES';
  end if;
  if p_is_discoverable and not exists (
    select 1 from public.profiles p where p.id = v_uid and p.account_status = 'active'
      and nullif(btrim(p.display_name), '') is not null
  ) then raise exception 'PROFILE_INCOMPLETE'; end if;
  insert into public.friend_preferences(
    user_id, is_discoverable, preferred_ranks, preferred_lanes, play_styles, play_times, voice_preference, updated_at
  ) values (
    v_uid, coalesce(p_is_discoverable, false),
    coalesce(p_preferred_ranks, '{}'), coalesce(p_preferred_lanes, '{}'),
    coalesce(p_play_styles, '{}'), coalesce(p_play_times, '{}'),
    coalesce(p_voice_preference, 'any'), now()
  )
  on conflict (user_id) do update set
    is_discoverable = excluded.is_discoverable,
    preferred_ranks = excluded.preferred_ranks,
    preferred_lanes = excluded.preferred_lanes,
    play_styles = excluded.play_styles,
    play_times = excluded.play_times,
    voice_preference = excluded.voice_preference,
    updated_at = now();
end;
$$;

create or replace function private.get_friend_candidates(
  p_limit integer default 10,
  p_after_score integer default null,
  p_after_id uuid default null
)
returns table (
  user_id uuid, handle text, display_name text, avatar_url text, bio text,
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
    select p.id, p.handle, p.display_name, p.avatar_url, p.bio,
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
  select r.id, r.handle, r.display_name, r.avatar_url, r.bio, r.lanes, r.heroes,
         r.rank_value, r.verified_value, r.verified_expires, r.styles, r.times, r.voice_value, r.score
  from ranked r
  where (p_after_score is null or r.score < p_after_score or (r.score = p_after_score and r.id > p_after_id))
  order by r.score desc, r.id asc
  limit least(greatest(coalesce(p_limit, 10), 1), 10);
end;
$$;

create or replace function private.submit_friend_swipe(p_target_id uuid, p_action text)
returns table (matched boolean, match_id uuid)
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_match_id uuid;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_target_id is null or p_target_id = v_uid or p_action is null or p_action not in ('like', 'pass') then raise exception 'INVALID_SWIPE'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':friend-swipe-limit', 0));
  if (select count(*) from public.friend_swipes s where s.actor_id = v_uid and s.created_at > now() - interval '24 hours') >= 120 then
    raise exception 'SWIPE_RATE_LIMITED';
  end if;
  v_low := least(v_uid, p_target_id); v_high := greatest(v_uid, p_target_id);
  perform pg_advisory_xact_lock(hashtextextended(v_low::text || ':' || v_high::text, 0));
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.account_status = 'active')
    or not exists (select 1 from public.profiles p join public.friend_preferences f on f.user_id = p.id
      where p.id = p_target_id and p.account_status = 'active' and f.is_discoverable)
    or not exists (select 1 from public.friend_preferences f where f.user_id = v_uid and f.is_discoverable)
    or exists (select 1 from public.friend_blocks b where (b.blocker_id = v_uid and b.blocked_id = p_target_id) or (b.blocker_id = p_target_id and b.blocked_id = v_uid))
    or exists (select 1 from public.friend_matches m where m.user_low = v_low and m.user_high = v_high) then
    raise exception 'TARGET_UNAVAILABLE';
  end if;
  insert into public.friend_swipes(actor_id, target_id, action) values (v_uid, p_target_id, p_action)
    on conflict (actor_id, target_id) do nothing;
  if not found then raise exception 'ALREADY_SWIPED'; end if;
  if p_action <> 'like' then return query select false, null::uuid; return; end if;
  if exists (select 1 from public.friend_swipes s where s.actor_id = p_target_id and s.target_id = v_uid and s.action = 'like') then
    insert into public.friend_matches(user_low, user_high) values (v_low, v_high)
      on conflict (user_low, user_high) do nothing returning id into v_match_id;
    if v_match_id is not null then return query select true, v_match_id; return; end if;
    select m.id into v_match_id from public.friend_matches m where m.user_low = v_low and m.user_high = v_high and m.status = 'active';
    return query select v_match_id is not null, v_match_id; return;
  end if;
  return query select false, null::uuid;
end;
$$;

create or replace function private.get_friend_matches()
returns table (
  match_id uuid, matched_at timestamptz, user_id uuid, handle text,
  display_name text, avatar_url text, rank_code text, verified_rank text,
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
  select m.id, m.matched_at, p.id, p.handle, p.display_name, p.avatar_url,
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

create or replace function private.unmatch_friend(p_match_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  update public.friend_matches set status = 'unmatched', ended_at = now()
  where id = p_match_id and status = 'active' and (user_low = v_uid or user_high = v_uid);
  if not found then raise exception 'MATCH_NOT_FOUND'; end if;
end;
$$;

create or replace function private.block_friend(p_target_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_low uuid; v_high uuid;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_target_id is null or p_target_id = v_uid then raise exception 'INVALID_TARGET'; end if;
  v_low := least(v_uid, p_target_id); v_high := greatest(v_uid, p_target_id);
  perform pg_advisory_xact_lock(hashtextextended(v_low::text || ':' || v_high::text, 0));
  insert into public.friend_blocks(blocker_id, blocked_id) values (v_uid, p_target_id) on conflict do nothing;
  update public.friend_matches set status = 'unmatched', ended_at = now()
    where user_low = v_low and user_high = v_high and status = 'active';
end;
$$;

create or replace function private.report_friend(p_target_id uuid, p_reason text, p_detail text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_target_id is null or p_target_id = v_uid or p_reason is null or p_reason not in ('spam','harassment','inappropriate','scam','other')
    or char_length(coalesce(p_detail,'')) > 500 then raise exception 'INVALID_REPORT'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':friend-report-limit', 0));
  if not exists (select 1 from public.profiles p where p.id = p_target_id) then raise exception 'TARGET_NOT_FOUND'; end if;
  if (select count(*) from public.friend_reports r where r.reporter_id = v_uid and r.created_at > now() - interval '24 hours') >= 5 then raise exception 'REPORT_RATE_LIMITED'; end if;
  insert into public.friend_reports(reporter_id, reported_user_id, reason, detail)
    values (v_uid, p_target_id, p_reason, nullif(btrim(coalesce(p_detail,'')), ''))
    returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'ALREADY_REPORTED'; end;
$$;

-- Defense in depth: private functions must not inherit PostgreSQL's default PUBLIC EXECUTE.
-- Authenticated receives explicit access because the public invoker wrappers call these functions.
revoke all on function private.get_friend_preferences(),
  private.set_friend_preferences(boolean,text[],text[],text[],text[],text),
  private.get_friend_candidates(integer,integer,uuid),
  private.submit_friend_swipe(uuid,text),
  private.get_friend_matches(),
  private.unmatch_friend(uuid),
  private.block_friend(uuid),
  private.report_friend(uuid,text,text)
from public, anon;

-- Public RPC surface: authenticated only; implementations stay in the non-exposed private schema.
grant execute on function private.get_friend_preferences() to authenticated;
grant execute on function private.set_friend_preferences(boolean,text[],text[],text[],text[],text) to authenticated;
grant execute on function private.get_friend_candidates(integer,integer,uuid) to authenticated;
grant execute on function private.submit_friend_swipe(uuid,text) to authenticated;
grant execute on function private.get_friend_matches() to authenticated;
grant execute on function private.unmatch_friend(uuid) to authenticated;
grant execute on function private.block_friend(uuid) to authenticated;
grant execute on function private.report_friend(uuid,text,text) to authenticated;

create or replace function public.get_friend_preferences()
returns setof public.friend_preferences language sql volatile security invoker set search_path = ''
as $$ select * from private.get_friend_preferences() $$;
create or replace function public.set_friend_preferences(p_is_discoverable boolean,p_preferred_ranks text[],p_preferred_lanes text[],p_play_styles text[],p_play_times text[],p_voice_preference text)
returns void language sql security invoker set search_path = ''
as $$ select private.set_friend_preferences($1,$2,$3,$4,$5,$6) $$;
create or replace function public.get_friend_candidates(p_limit integer default 10,p_after_score integer default null,p_after_id uuid default null)
returns table(user_id uuid,handle text,display_name text,avatar_url text,bio text,preferred_lanes text[],preferred_heroes uuid[],rank_code text,verified_rank text,verified_rank_expires_at timestamptz,play_styles text[],play_times text[],voice_preference text,compatibility_score integer)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_friend_candidates($1,$2,$3) $$;
create or replace function public.submit_friend_swipe(p_target_id uuid,p_action text)
returns table(matched boolean,match_id uuid) language sql security invoker set search_path = ''
as $$ select * from private.submit_friend_swipe($1,$2) $$;
create or replace function public.get_friend_matches()
returns table(match_id uuid,matched_at timestamptz,user_id uuid,handle text,display_name text,avatar_url text,rank_code text,verified_rank text,preferred_lanes text[],preferred_heroes uuid[],game_name text,contact_links jsonb,play_styles text[],play_times text[],voice_preference text)
language sql stable security invoker set search_path = ''
as $$ select * from private.get_friend_matches() $$;
create or replace function public.unmatch_friend(p_match_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.unmatch_friend($1) $$;
create or replace function public.block_friend(p_target_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.block_friend($1) $$;
create or replace function public.report_friend(p_target_id uuid,p_reason text,p_detail text default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.report_friend($1,$2,$3) $$;

revoke all on function public.get_friend_preferences(), public.set_friend_preferences(boolean,text[],text[],text[],text[],text),
  public.get_friend_candidates(integer,integer,uuid), public.submit_friend_swipe(uuid,text),
  public.get_friend_matches(), public.unmatch_friend(uuid), public.block_friend(uuid),
  public.report_friend(uuid,text,text) from public, anon;
grant execute on function public.get_friend_preferences(), public.set_friend_preferences(boolean,text[],text[],text[],text[],text),
  public.get_friend_candidates(integer,integer,uuid), public.submit_friend_swipe(uuid,text),
  public.get_friend_matches(), public.unmatch_friend(uuid), public.block_friend(uuid),
  public.report_friend(uuid,text,text) to authenticated;


-- Admin moderation for player reports, reusing the existing admin authorization pattern.
create or replace function public.admin_list_friend_reports(p_status text default 'new', p_limit integer default 100)
returns table (
  id uuid, reporter_id uuid, reporter_name text, reported_user_id uuid,
  reported_name text, reason text, detail text, status text, created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_status is not null and p_status not in ('new','reviewed','dismissed','actioned','all') then raise exception 'INVALID_STATUS'; end if;
  return query
  select r.id, r.reporter_id, coalesce(a.display_name, a.handle, 'ผู้ใช้'),
    r.reported_user_id, coalesce(b.display_name, b.handle, 'ผู้ใช้'),
    r.reason, r.detail, r.status, r.created_at
  from public.friend_reports r
  left join public.profiles a on a.id = r.reporter_id
  left join public.profiles b on b.id = r.reported_user_id
  where coalesce(p_status, 'new') = 'all' or r.status = coalesce(p_status, 'new')
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 100);
end;
$$;

create or replace function public.admin_update_friend_report(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if p_status not in ('reviewed','dismissed','actioned') then raise exception 'INVALID_STATUS'; end if;
  update public.friend_reports set status = p_status, updated_at = now() where id = p_id;
  if not found then raise exception 'REPORT_NOT_FOUND'; end if;
end;
$$;

revoke all on function public.admin_list_friend_reports(text,integer), public.admin_update_friend_report(uuid,text) from public, anon;
grant execute on function public.admin_list_friend_reports(text,integer), public.admin_update_friend_report(uuid,text) to authenticated;

notify pgrst, 'reload schema';
