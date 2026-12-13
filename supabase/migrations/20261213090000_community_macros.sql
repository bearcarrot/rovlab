-- Community Macro Planner snapshots.
-- Additive migration only. Review and apply manually; never run as part of the app deployment.
-- One compact JSONB snapshot per owner + local IndexedDB Scenario. No Storage, Realtime or Edge Function.

begin;

create table if not exists public.community_macros (
  id uuid primary key default gen_random_uuid(),
  source_scenario_id text not null check (char_length(source_scenario_id) between 1 and 64),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  description text not null default '' check (char_length(description) <= 300),
  data jsonb not null check (
    case
      when jsonb_typeof(data) is distinct from 'object'
        or jsonb_typeof(data->'steps') is distinct from 'array' then false
      else jsonb_array_length(data->'steps') between 1 and 30 and pg_column_size(data) <= 262144
    end
  ),
  step_count smallint not null check (step_count between 1 and 30),
  version integer not null default 1 check (version > 0),
  visibility text not null default 'public' check (visibility in ('private', 'public')),
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint community_macros_owner_source_unique unique (owner_id, source_scenario_id)
);

create index if not exists community_macros_public_recent_idx
  on public.community_macros (published_at desc)
  where visibility = 'public';

create index if not exists community_macros_owner_updated_idx
  on public.community_macros (owner_id, updated_at desc);

alter table public.community_macros enable row level security;

drop policy if exists "read public or own community macros" on public.community_macros;
create policy "read public or own community macros"
  on public.community_macros for select to anon, authenticated
  using (visibility = 'public' or owner_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "owners insert community macros" on public.community_macros;
create policy "owners insert community macros"
  on public.community_macros for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active')
  );

drop policy if exists "owners update community macros" on public.community_macros;
create policy "owners update community macros"
  on public.community_macros for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.account_status = 'active')
  );

drop policy if exists "owners delete community macros" on public.community_macros;
create policy "owners delete community macros"
  on public.community_macros for delete to authenticated
  using (owner_id = (select auth.uid()));

grant select on public.community_macros to anon, authenticated;
grant insert, update, delete on public.community_macros to authenticated;

commit;
