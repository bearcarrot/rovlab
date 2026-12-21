-- Cross-instance lease for Hero Videos refreshes.
-- The in-memory inflight map only coordinates requests handled by one Edge Function isolate.
-- This table/RPC pair makes refresh ownership atomic across all running isolates.
create table if not exists public.hero_video_refresh_locks (
  hero_id uuid primary key references public.heroes (id) on delete cascade,
  owner uuid not null,
  expires_at timestamptz not null
);

alter table public.hero_video_refresh_locks enable row level security;
revoke all on public.hero_video_refresh_locks from public, anon, authenticated, service_role;

create or replace function public.try_acquire_hero_video_refresh_lock(
  p_hero_id uuid,
  p_owner uuid,
  p_lease_seconds integer default 180
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acquired boolean := false;
  v_lease_seconds integer := greatest(15, least(coalesce(p_lease_seconds, 180), 300));
begin
  if p_hero_id is null or p_owner is null then
    return false;
  end if;

  insert into public.hero_video_refresh_locks (hero_id, owner, expires_at)
  values (
    p_hero_id,
    p_owner,
    clock_timestamp() + make_interval(secs => v_lease_seconds)
  )
  on conflict (hero_id) do update
    set owner = excluded.owner,
        expires_at = excluded.expires_at
    where public.hero_video_refresh_locks.expires_at <= clock_timestamp()
  returning true into v_acquired;

  return coalesce(v_acquired, false);
end;
$$;

create or replace function public.release_hero_video_refresh_lock(
  p_hero_id uuid,
  p_owner uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_hero_id is null or p_owner is null then
    return false;
  end if;

  delete from public.hero_video_refresh_locks
  where hero_id = p_hero_id
    and owner = p_owner;

  return found;
end;
$$;

revoke all on function public.try_acquire_hero_video_refresh_lock(uuid, uuid, integer)
  from public, anon, authenticated;
revoke all on function public.release_hero_video_refresh_lock(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.try_acquire_hero_video_refresh_lock(uuid, uuid, integer)
  to service_role;
grant execute on function public.release_hero_video_refresh_lock(uuid, uuid)
  to service_role;
