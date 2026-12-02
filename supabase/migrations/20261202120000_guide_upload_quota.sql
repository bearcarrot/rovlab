-- Daily quota for Community Guide cover uploads (/api/guide-upload -> R2).
-- Security review 2026-12-02: any member could upload 2 MB covers without limit and fill the R2 Free tier (10 GB).
-- Per member: 10 covers per Bangkok day. Whole site: 200 per day (400 MB worst case), so a batch of free accounts cannot
-- fill the bucket quickly either. Suspended accounts cannot upload.
-- The RPC runs as the caller (auth.uid()); /api/guide-upload calls it with the member's own JWT, so no service-role key is needed.
-- Additive: two new tables (no client access) and one new function.
-- Rollback: drop function public.consume_guide_upload_quota(); drop table public.guide_upload_usage, public.guide_upload_usage_global;

create table if not exists public.guide_upload_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  n integer not null default 0,
  primary key (user_id, day)
);
alter table public.guide_upload_usage enable row level security;
revoke all on table public.guide_upload_usage from anon, authenticated;
drop policy if exists "no client access" on public.guide_upload_usage;
create policy "no client access" on public.guide_upload_usage for all to anon, authenticated using (false) with check (false);

create table if not exists public.guide_upload_usage_global (
  day date primary key,
  n integer not null default 0
);
alter table public.guide_upload_usage_global enable row level security;
revoke all on table public.guide_upload_usage_global from anon, authenticated;
drop policy if exists "no client access" on public.guide_upload_usage_global;
create policy "no client access" on public.guide_upload_usage_global for all to anon, authenticated using (false) with check (false);

-- Returns 'ok' | 'user_limit' | 'global_limit' | 'suspended' | 'unauthenticated'. 'ok' has already counted the upload.
create or replace function public.consume_guide_upload_quota()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Asia/Bangkok')::date;
  v_user_limit constant integer := 10;
  v_global_limit constant integer := 200;
  v_u integer;
  v_g integer;
begin
  if v_uid is null then
    return 'unauthenticated';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.account_status = 'suspended') then
    return 'suspended';
  end if;

  insert into public.guide_upload_usage as u (user_id, day, n)
  values (v_uid, v_day, 1)
  on conflict (user_id, day) do update set n = u.n + 1 where u.n < v_user_limit
  returning u.n into v_u;
  if v_u is null then
    return 'user_limit';
  end if;

  insert into public.guide_upload_usage_global as g (day, n)
  values (v_day, 1)
  on conflict (day) do update set n = g.n + 1 where g.n < v_global_limit
  returning g.n into v_g;
  if v_g is null then
    update public.guide_upload_usage set n = n - 1 where user_id = v_uid and day = v_day;
    return 'global_limit';
  end if;

  if random() < 0.02 then
    delete from public.guide_upload_usage where day < v_day - 14;
    delete from public.guide_upload_usage_global where day < v_day - 14;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.consume_guide_upload_quota() from public, anon;
grant execute on function public.consume_guide_upload_quota() to authenticated;

notify pgrst, 'reload schema';
