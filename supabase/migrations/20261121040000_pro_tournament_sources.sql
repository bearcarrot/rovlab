-- Separate Pro statistics by their Liquipedia tournament/stage page.
-- Existing Pro rows remain visible as the default RPL source; all/high rows stay in `ranked`.

alter table public.hero_stats
  add column if not exists source_key text not null default 'ranked';

update public.hero_stats
set source_key = 'RoV_Pro_League/2026/Winter/Statistics'
where rank_tier = 'pro' and source_key = 'ranked';

alter table public.hero_stats
  drop constraint if exists hero_stats_hero_id_patch_id_rank_tier_key;

alter table public.hero_stats
  add constraint hero_stats_hero_patch_rank_source_key
  unique (hero_id, patch_id, rank_tier, source_key);

-- Read path filters by patch + rank + source; retain the old prefix for all/high while
-- avoiding a scan across every Pro tournament when one source is selected.
drop index if exists public.hero_stats_patch_id_rank_tier_tier_idx;
create index hero_stats_patch_rank_source_tier_idx
  on public.hero_stats (patch_id, rank_tier, source_key, tier);

-- Old V1.0.0 AdminEditor inserts Pro rows without source_key. Route those rows to
-- the legacy RPL bucket instead of leaving them under the ranked default.
create or replace function public.rovlab_legacy_pro_source_key()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.rank_tier = 'pro' and new.source_key = 'ranked' then
    new.source_key := 'RoV_Pro_League/2026/Winter/Statistics';
  end if;
  return new;
end;
$function$;

create trigger hero_stats_legacy_pro_source_key
before insert or update of rank_tier, source_key on public.hero_stats
for each row execute function public.rovlab_legacy_pro_source_key();

-- Keep ranked all/high imports compatible with the new source dimension.
create or replace function public.admin_import_rank_list(p_patch uuid, p_rank text, p_rows jsonb, p_counters boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  n_stats int := 0;
  n_counters int := 0;
  n_tiers int := 0;
  n_tl int := 0;
  unmatched jsonb;
  tl_id uuid;
  is_auto boolean := (p_rank = 'all');
begin
  if not public.is_admin() then
    raise exception 'ต้องเป็นแอดมินเท่านั้น';
  end if;
  if p_rank not in ('all', 'high') then
    raise exception 'rank ไม่ถูกต้อง: %', p_rank;
  end if;
  if not exists (select 1 from public.patches where id = p_patch) then
    raise exception 'ไม่พบแพตช์';
  end if;

  create temp table _src on commit drop as
  select
    (r->>'id')::int            as game_id,
    r->>'name'                 as name,
    (r->>'win_rate')::numeric  as wr,
    (r->>'pick_rate')::numeric as pr,
    (r->>'ban_rate')::numeric  as br,
    coalesce((r->>'matches')::int, 0) as m,
    nullif(r->>'w1', '')::int  as w1,
    nullif(r->>'w2', '')::int  as w2,
    nullif(r->>'w3', '')::int  as w3,
    case nullif(r->>'tid', '')::int
      when 1 then 'S+' when 2 then 'S' when 3 then 'A' when 4 then 'B' when 5 then 'C'
    end                        as tid_tier
  from jsonb_array_elements(p_rows) r;

  select coalesce(jsonb_agg(jsonb_build_object('id', s.game_id, 'name', s.name) order by s.game_id), '[]'::jsonb)
    into unmatched
  from _src s
  where not exists (select 1 from public.heroes h where h.hero_id = s.game_id);

  -- Snapshot only the ranked (all/high) source, never Pro tournament rows.
  create temp table _old_ranks on commit drop as
  with target_patch as (
    select released_at from public.patches where id = p_patch
  ),
  source_patch as (
    select case
      when exists (
        select 1 from public.hero_stats
        where patch_id = p_patch and rank_tier = p_rank and source_key = 'ranked'
      ) then p_patch
      else (
        select p.id
        from public.patches p, target_patch t
        where p.released_at < t.released_at
          and exists (
            select 1 from public.hero_stats hs
            where hs.patch_id = p.id and hs.rank_tier = p_rank and hs.source_key = 'ranked'
          )
        order by p.released_at desc
        limit 1
      )
    end as id
  )
  select
    hs.hero_id,
    row_number() over (order by hs.win_rate desc, h.name asc, hs.hero_id) as win_rank,
    row_number() over (order by hs.pick_rate desc, h.name asc, hs.hero_id) as pick_rank,
    row_number() over (order by hs.ban_rate desc, h.name asc, hs.hero_id) as ban_rank
  from public.hero_stats hs
  join public.heroes h on h.id = hs.hero_id
  join source_patch sp on sp.id = hs.patch_id
  where hs.rank_tier = p_rank and hs.source_key = 'ranked';

  -- New all/high rows and conflicts always stay in the ranked source.
  with up as (
    insert into public.hero_stats (hero_id, patch_id, rank_tier, source_key, win_rate, pick_rate, ban_rate, tier, matches)
    select h.id, p_patch, p_rank, 'ranked', s.wr, s.pr, s.br,
           coalesce(
             s.tid_tier,
             case when s.wr >= 52 then 'S+' when s.wr >= 50.5 then 'S' when s.wr >= 49 then 'A' when s.wr >= 47.5 then 'B' else 'C' end
           ),
           s.m
    from _src s join public.heroes h on h.hero_id = s.game_id
    on conflict (hero_id, patch_id, rank_tier, source_key) do update
      set win_rate = excluded.win_rate, pick_rate = excluded.pick_rate, ban_rate = excluded.ban_rate,
          matches = excluded.matches
    returning 1
  )
  select count(*) into n_stats from up;

  update public.hero_stats hs
  set previous_win_rate_rank = old.win_rank,
      previous_pick_rate_rank = old.pick_rank,
      previous_ban_rate_rank = old.ban_rank
  from _old_ranks old
  where hs.hero_id = old.hero_id
    and hs.patch_id = p_patch
    and hs.rank_tier = p_rank
    and hs.source_key = 'ranked';

  if is_auto then
    with u as (
      update public.hero_stats hs
      set tier = s.tid_tier
      from _src s join public.heroes h on h.hero_id = s.game_id
      where hs.hero_id = h.id and hs.patch_id = p_patch and hs.rank_tier = p_rank
        and hs.source_key = 'ranked'
        and s.tid_tier is not null and hs.tier is distinct from s.tid_tier
      returning 1
    )
    select count(*) into n_tiers from u;

    if exists (select 1 from _src s join public.heroes h on h.hero_id = s.game_id where s.tid_tier is not null) then
      select id into tl_id from public.tier_lists
      where patch_id = p_patch and rank_tier = p_rank and lane is null
      limit 1;
      if tl_id is null then
        insert into public.tier_lists (patch_id, rank_tier) values (p_patch, p_rank) returning id into tl_id;
      end if;

      with e as (
        insert into public.tier_list_entries (tier_list_id, hero_id, tier)
        select tl_id, h.id, s.tid_tier
        from _src s join public.heroes h on h.hero_id = s.game_id
        where s.tid_tier is not null
        on conflict (tier_list_id, hero_id) do update set tier = excluded.tier
        returning 1
      )
      select count(*) into n_tl from e;
    end if;
  end if;

  if p_counters then
    create temp table _pairs on commit drop as
    select v.id as victim, w.id as winner, p.rk
    from (
      select s.game_id as target, s.w1 as lost_to_target, 1 as rk from _src s where s.w1 is not null
      union all select s.game_id, s.w2, 2 from _src s where s.w2 is not null
      union all select s.game_id, s.w3, 3 from _src s where s.w3 is not null
    ) p
    join public.heroes w on w.hero_id = p.target
    join public.heroes v on v.hero_id = p.lost_to_target;

    with ins as (
      insert into public.hero_counters (hero_id, counter_hero_id, strength, reason)
      select pr.victim, pr.winner,
             case pr.rk when 1 then 'best' when 2 then 'good' else 'situational' end,
             'ชนะทางอันดับ ' || pr.rk || ' ตามสถิติแรงก์จริง'
      from _pairs pr
      on conflict (hero_id, counter_hero_id) do update
        set strength = excluded.strength, reason = excluded.reason
        where (public.hero_counters.reason = 'ตามสถิติแรงก์จริง'
          or public.hero_counters.reason like 'ชนะทางอันดับ _ ตามสถิติแรงก์จริง')
      returning 1
    )
    select count(*) into n_counters from ins;

    delete from public.hero_counters hc
    where (hc.reason = 'ตามสถิติแรงก์จริง'
        or hc.reason like 'ชนะทางอันดับ _ ตามสถิติแรงก์จริง')
      and not exists (select 1 from _pairs pr where pr.victim = hc.hero_id and pr.winner = hc.counter_hero_id);
  end if;

  return jsonb_build_object(
    'stats', n_stats,
    'counters', n_counters,
    'tiers', n_tiers,
    'tierList', n_tl,
    'tierMode', case when is_auto then 'tid' else 'keep' end,
    'unmatched', unmatched
  );
end;
$function$;

create table public.pro_sources (
  source_key text primary key,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  liquipedia_page text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pro_sources_page_valid check (liquipedia_page ~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/Statistics$')
);

insert into public.pro_sources (source_key, display_name, liquipedia_page)
values (
  'RoV_Pro_League/2026/Winter/Statistics',
  'RoV Pro League · 2026 Winter',
  'RoV_Pro_League/2026/Winter/Statistics'
)
on conflict (source_key) do update set
  display_name = excluded.display_name,
  liquipedia_page = excluded.liquipedia_page,
  updated_at = now();

alter table public.pro_sources enable row level security;
create policy "pro sources are public read" on public.pro_sources
  for select to anon, authenticated using (true);
grant select on public.pro_sources to anon, authenticated;

create or replace function public.admin_import_pro_stats_v2(
  p_patch uuid,
  p_source_key text,
  p_source_label text,
  p_liquipedia_page text,
  p_rows jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare
  n_stats int := 0;
  unmatched jsonb;
  v_rank_tier text := case when p_source_key = 'RoV_Pro_League/2026/Winter/Statistics' then 'pro' else 'pro:' || p_source_key end;
begin
  if not public.is_admin() then raise exception 'ต้องเป็นแอดมินเท่านั้น'; end if;
  if not exists (select 1 from public.patches where id = p_patch) then raise exception 'ไม่พบแพตช์'; end if;
  if p_source_key is null or p_source_key <> p_liquipedia_page
     or p_liquipedia_page !~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/Statistics$'
     or p_source_label is null or char_length(btrim(p_source_label)) not between 1 and 80 then
    raise exception 'ข้อมูลรายการแข่งขันไม่ถูกต้อง';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'รูปแบบข้อมูลสถิติไม่ถูกต้อง';
  end if;
  if jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 200 then
    raise exception 'จำนวนข้อมูลสถิติไม่ถูกต้อง';
  end if;

  create temp table _pro on commit drop as
  select
    lower(regexp_replace(r->>'name', '[^[:alnum:]]', '', 'g')) as k,
    r->>'name' as name,
    (r->>'picks')::int as m,
    (r->>'win_rate')::numeric as wr,
    (r->>'pick_rate')::numeric as pr,
    (r->>'ban_rate')::numeric as br,
    r->>'tier' as tier
  from jsonb_array_elements(p_rows) r;

  update _pro p set k = a.db_key
  from (values
    ('flowbornmarksman', 'flowborncarry'),
    ('wirosableng', 'wiro'),
    ('sikongzhen', 'boltbaron'),
    ('arthur', 'mortos')
  ) as a(lp_key, db_key)
  where p.k = a.lp_key;

  if exists (select 1 from _pro where k = '' or m is null or m < 0 or wr is null or wr not between 0 and 100 or pr is null or pr not between 0 and 100 or br is null or br not between 0 and 100 or tier is null or tier not in ('S+','S','A','B','C'))
     or exists (select 1 from _pro group by k having count(*) > 1) then
    raise exception 'ข้อมูลสถิติผิดรูปแบบหรือมีฮีโร่ซ้ำ';
  end if;

  select coalesce(jsonb_agg(p.name order by p.name), '[]'::jsonb) into unmatched
  from _pro p
  where not exists (select 1 from public.heroes h where lower(regexp_replace(h.name, '[^[:alnum:]]', '', 'g')) = p.k);

  insert into public.pro_sources (source_key, display_name, liquipedia_page)
  values (p_source_key, btrim(p_source_label), p_liquipedia_page)
  on conflict (source_key) do update set
    display_name = excluded.display_name,
    liquipedia_page = excluded.liquipedia_page,
    updated_at = now();

  with up as (
    insert into public.hero_stats (hero_id, patch_id, rank_tier, source_key, win_rate, pick_rate, ban_rate, tier, matches)
    select h.id, p_patch, v_rank_tier, p_source_key, p.wr, p.pr, p.br, p.tier, p.m
    from _pro p
    join public.heroes h on lower(regexp_replace(h.name, '[^[:alnum:]]', '', 'g')) = p.k
    on conflict (hero_id, patch_id, rank_tier, source_key) do update set
      win_rate = excluded.win_rate,
      pick_rate = excluded.pick_rate,
      ban_rate = excluded.ban_rate,
      tier = excluded.tier,
      matches = excluded.matches
    returning 1
  ) select count(*) into n_stats from up;

  return jsonb_build_object('stats', n_stats, 'unmatched', unmatched, 'source_key', p_source_key, 'source_label', btrim(p_source_label));
end;
$function$;

revoke all on function public.admin_import_pro_stats_v2(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.admin_import_pro_stats_v2(uuid, text, text, text, jsonb) to authenticated;

-- Preserve the old RPC for clients that still call it; route it to the legacy RPL source.
create or replace function public.admin_import_pro_stats(p_patch uuid, p_rows jsonb)
returns jsonb
language sql security definer set search_path = '' as $function$
  select public.admin_import_pro_stats_v2(
    p_patch,
    'RoV_Pro_League/2026/Winter/Statistics',
    'RoV Pro League · 2026 Winter',
    'RoV_Pro_League/2026/Winter/Statistics',
    p_rows
  );
$function$;

revoke all on function public.admin_import_pro_stats(uuid, jsonb) from public, anon;
grant execute on function public.admin_import_pro_stats(uuid, jsonb) to authenticated;

-- Rollback: drop trigger hero_stats_legacy_pro_source_key and function public.rovlab_legacy_pro_source_key();
-- Drop hero_stats_patch_rank_source_tier_idx and recreate hero_stats_patch_id_rank_tier_tier_idx
-- on (patch_id, rank_tier, tier). Then restore the pre-migration admin_import_rank_list, admin_import_pro_stats, and
-- hero_stats query code. Re-add the old UNIQUE(hero_id, patch_id, rank_tier) constraint; keep
-- source_key/pro_sources and the new tournament rows so no imported source data is discarded.
-- The old app reads only rank_tier='pro' (the RPL rows); other tournament rows use pro:<source_key>.
