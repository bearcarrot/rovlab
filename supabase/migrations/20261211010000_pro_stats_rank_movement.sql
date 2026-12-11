-- Track Pro rank movement against the previous import of the same tournament source.
-- Prefer the current patch when re-importing it; otherwise compare with the latest earlier patch.
create or replace function public.admin_import_pro_stats_v2(
  p_patch uuid, p_source_key text, p_source_label text, p_liquipedia_page text, p_rows jsonb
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
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'รูปแบบข้อมูลสถิติไม่ถูกต้อง'; end if;
  if jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 200 then raise exception 'จำนวนข้อมูลสถิติไม่ถูกต้อง'; end if;

  create temp table _pro on commit drop as
  select lower(regexp_replace(r->>'name', '[^[:alnum:]]', '', 'g')) as k,
         r->>'name' as name, (r->>'picks')::int as m,
         (r->>'win_rate')::numeric as wr, (r->>'pick_rate')::numeric as pr,
         (r->>'ban_rate')::numeric as br, r->>'tier' as tier
  from jsonb_array_elements(p_rows) r;

  update _pro p set k = a.db_key
  from (values ('flowbornmarksman', 'flowborncarry'), ('wirosableng', 'wiro'),
               ('sikongzhen', 'boltbaron'), ('arthur', 'mortos')) as a(lp_key, db_key)
  where p.k = a.lp_key;

  if exists (
    select 1 from _pro
    where k = '' or m is null or m < 0 or wr is null or wr not between 0 and 100
       or pr is null or pr not between 0 and 100 or br is null or br not between 0 and 100
       or tier is null or tier not in ('S+','S','A','B','C')
  ) or exists (select 1 from _pro group by k having count(*) > 1) then
    raise exception 'ข้อมูลสถิติผิดรูปแบบหรือมีฮีโร่ซ้ำ';
  end if;

  select coalesce(jsonb_agg(p.name order by p.name), '[]'::jsonb) into unmatched
  from _pro p
  where not exists (
    select 1 from public.heroes h
    where lower(regexp_replace(h.name, '[^[:alnum:]]', '', 'g')) = p.k
  );

  -- Snapshot the matching source before upsert. Re-imports compare with the same patch;
  -- a new patch compares with the latest earlier patch of this tournament only.
  create temp table _old_ranks on commit drop as
  with target_patch as (select released_at from public.patches where id = p_patch),
  source_patch as (
    select case
      when exists (select 1 from public.hero_stats
        where patch_id = p_patch and rank_tier = v_rank_tier and source_key = p_source_key)
      then p_patch
      else (
        select p.id from public.patches p, target_patch t
        where p.released_at < t.released_at
          and exists (select 1 from public.hero_stats hs
            where hs.patch_id = p.id and hs.rank_tier = v_rank_tier and hs.source_key = p_source_key)
        order by p.released_at desc limit 1
      )
    end as id
  )
  select hs.hero_id,
    row_number() over (order by hs.win_rate desc, h.name asc, hs.hero_id) as win_rank,
    row_number() over (order by hs.pick_rate desc, h.name asc, hs.hero_id) as pick_rank,
    row_number() over (order by hs.ban_rate desc, h.name asc, hs.hero_id) as ban_rank
  from public.hero_stats hs
  join public.heroes h on h.id = hs.hero_id
  join source_patch sp on sp.id = hs.patch_id
  where hs.rank_tier = v_rank_tier and hs.source_key = p_source_key;

  insert into public.pro_sources (source_key, display_name, liquipedia_page)
  values (p_source_key, btrim(p_source_label), p_liquipedia_page)
  on conflict (source_key) do update set
    display_name = excluded.display_name, liquipedia_page = excluded.liquipedia_page, updated_at = now();

  with up as (
    insert into public.hero_stats (hero_id, patch_id, rank_tier, source_key, win_rate, pick_rate, ban_rate, tier, matches)
    select h.id, p_patch, v_rank_tier, p_source_key, p.wr, p.pr, p.br, p.tier, p.m
    from _pro p
    join public.heroes h on lower(regexp_replace(h.name, '[^[:alnum:]]', '', 'g')) = p.k
    on conflict (hero_id, patch_id, rank_tier, source_key) do update set
      win_rate = excluded.win_rate, pick_rate = excluded.pick_rate, ban_rate = excluded.ban_rate,
      tier = excluded.tier, matches = excluded.matches
    returning 1
  ) select count(*) into n_stats from up;

  update public.hero_stats hs
  set previous_win_rate_rank = old.win_rank,
      previous_pick_rate_rank = old.pick_rank,
      previous_ban_rate_rank = old.ban_rank
  from _old_ranks old
  where hs.hero_id = old.hero_id and hs.patch_id = p_patch
    and hs.rank_tier = v_rank_tier and hs.source_key = p_source_key;

  return jsonb_build_object(
    'stats', n_stats, 'unmatched', unmatched, 'source_key', p_source_key,
    'source_label', btrim(p_source_label), 'has_baseline', exists (select 1 from _old_ranks)
  );
end;
$function$;

revoke all on function public.admin_import_pro_stats_v2(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.admin_import_pro_stats_v2(uuid, text, text, text, jsonb) to authenticated;
