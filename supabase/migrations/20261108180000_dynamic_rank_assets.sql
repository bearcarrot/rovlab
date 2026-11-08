-- Dynamic Verified Rank catalog. Existing ranks are seeded before replacing fixed CHECK constraints.
create table if not exists public.rank_assets (
  rank_code text primary key
    check (rank_code ~ '^[a-z][a-z0-9_]{1,63}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  aliases text[] not null default '{}',
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rank_assets_image_url_check
    check (image_url is null or (char_length(image_url) <= 2048 and image_url ~ '^https://'))
);

insert into public.rank_assets (rank_code, name, aliases, image_url, sort_order)
values
  ('supreme', 'Supreme', array['Supreme'], 'https://assets.rovlab.app/rank/Supreme.png', 10),
  ('immortal', 'Immortal', array['Immortal'], 'https://assets.rovlab.app/rank/Immortal.png', 20),
  ('glorious_ruler', 'Glorious Ruler', array['Glorious Ruler', 'Glorious'], 'https://assets.rovlab.app/rank/Glorious.webp', 30)
on conflict (rank_code) do update
set name = excluded.name,
    aliases = excluded.aliases,
    image_url = coalesce(public.rank_assets.image_url, excluded.image_url),
    sort_order = excluded.sort_order;

alter table public.rank_assets enable row level security;
drop policy if exists "active ranks are public" on public.rank_assets;
create policy "active ranks are public"
  on public.rank_assets for select to anon, authenticated
  using (is_active = true or (select public.is_admin()));
drop policy if exists "admins manage rank assets" on public.rank_assets;
create policy "admins manage rank assets"
  on public.rank_assets for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.rank_assets to anon, authenticated;
grant insert, update, delete on public.rank_assets to authenticated;
grant all on public.rank_assets to service_role;

-- The rank catalog is now the source of truth for both active profiles and submitted requests.
alter table public.profiles drop constraint if exists profiles_verified_rank_check;
alter table public.profiles drop constraint if exists profiles_verified_rank_fkey;
alter table public.profiles
  add constraint profiles_verified_rank_fkey
  foreign key (verified_rank) references public.rank_assets(rank_code)
  on update cascade on delete restrict;

alter table public.rank_verification_requests drop constraint if exists rank_verification_requests_requested_rank_check;
alter table public.rank_verification_requests drop constraint if exists rank_verification_requests_requested_rank_fkey;
alter table public.rank_verification_requests
  add constraint rank_verification_requests_requested_rank_fkey
  foreign key (requested_rank) references public.rank_assets(rank_code)
  on update cascade on delete restrict;

create index if not exists rank_assets_active_order_idx
  on public.rank_assets (is_active, sort_order, name);

comment on table public.rank_assets is
  'Admin-managed Verified Rank catalog. Keep rows referenced by profiles/requests; deactivate instead of deleting.';
