-- Isolated Gemini quota for Verified Rank evidence analysis.
-- This does not read or modify scoreboard OCR quota tables/functions.

create table if not exists public.rank_verification_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  n integer not null default 0 check (n >= 0),
  last_at timestamptz,
  primary key (user_id, day)
);

create table if not exists public.rank_verification_usage_global (
  day date primary key,
  n integer not null default 0 check (n >= 0)
);

alter table public.rank_verification_usage enable row level security;
alter table public.rank_verification_usage_global enable row level security;
revoke all on public.rank_verification_usage from public, anon, authenticated;
revoke all on public.rank_verification_usage_global from public, anon, authenticated;

create or replace function public.consume_rank_verification_quota(
  p_user uuid,
  p_user_limit integer default 2,
  p_global_limit integer default 100,
  p_cooldown_seconds integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'America/Los_Angeles')::date;
  v_resets timestamptz := ((v_day + 1)::timestamp) at time zone 'America/Los_Angeles';
  v_last timestamptz;
  v_user_n integer;
  v_global_n integer;
begin
  if p_user is null then
    return jsonb_build_object('status', 'bad_user', 'resets_at', v_resets);
  end if;

  perform pg_advisory_xact_lock(hashtextextended('rank-verification:user:' || p_user::text || ':' || v_day::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('rank-verification:global:' || v_day::text, 0));

  select u.last_at into v_last
  from public.rank_verification_usage u
  where u.user_id = p_user and u.day = v_day;

  if v_last is not null and now() - v_last < make_interval(secs => greatest(coalesce(p_cooldown_seconds, 30), 0)) then
    return jsonb_build_object('status', 'cooldown', 'resets_at', v_resets);
  end if;

  insert into public.rank_verification_usage as u (user_id, day, n, last_at)
  values (p_user, v_day, 1, now())
  on conflict (user_id, day) do update
    set n = u.n + 1, last_at = now()
    where u.n + 1 <= greatest(coalesce(p_user_limit, 2), 1)
  returning u.n into v_user_n;

  if v_user_n is null then
    return jsonb_build_object('status', 'user_limit', 'resets_at', v_resets);
  end if;

  insert into public.rank_verification_usage_global as g (day, n)
  values (v_day, 1)
  on conflict (day) do update
    set n = g.n + 1
    where g.n + 1 <= greatest(coalesce(p_global_limit, 100), 1)
  returning g.n into v_global_n;

  if v_global_n is null then
    update public.rank_verification_usage
       set n = greatest(n - 1, 0), last_at = now() - interval '1 day'
     where user_id = p_user and day = v_day;
    return jsonb_build_object('status', 'global_limit', 'resets_at', v_resets);
  end if;

  if random() < 0.02 then
    delete from public.rank_verification_usage where day < v_day - 7;
    delete from public.rank_verification_usage_global where day < v_day - 7;
  end if;

  return jsonb_build_object('status', 'ok', 'resets_at', v_resets, 'user_remaining', greatest(coalesce(p_user_limit, 2), 1) - v_user_n);
end;
$$;

create or replace function public.refund_rank_verification_quota(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if p_user is null then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('rank-verification:user:' || p_user::text || ':' || v_day::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('rank-verification:global:' || v_day::text, 0));

  update public.rank_verification_usage
     set n = greatest(n - 1, 0), last_at = now() - interval '1 day'
   where user_id = p_user and day = v_day;

  update public.rank_verification_usage_global
     set n = greatest(n - 1, 0)
   where day = v_day;
end;
$$;

revoke all on function public.consume_rank_verification_quota(uuid, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.refund_rank_verification_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_rank_verification_quota(uuid, integer, integer, integer) to service_role;
grant execute on function public.refund_rank_verification_quota(uuid) to service_role;
