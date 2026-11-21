-- Count item usage by distinct players instead of match observations.
-- Local V1.1.0 migration draft. Do NOT apply to Production before Preview approval.
-- Additive response change: existing `matches` is retained for context; `players` is the
-- unique-player numerator and `users` remains the unique-player denominator.
-- Source observations remain restricted to share_items=true and verified slots.

create or replace function public.hero_item_usage(
  p_hero uuid,
  p_from date default null,
  p_to date default null,
  p_patch uuid default null,
  p_min_users int default 5
)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with obs as (
    select o.id, m.user_id, o.verified_count,
           ((o.team = m.my_team) = (m.result = 'victory')) as won,
           array[o.slot1, o.slot2, o.slot3, o.slot4, o.slot5, o.slot6] as slots
      from public.match_item_obs o
      join public.match_results m on m.id = o.match_id
     where o.hero_id = p_hero
       and m.share_items
       and o.slot_src is not null
       and o.verified_count >= 1
       and (p_from is null or m.played_at >= p_from)
       and (p_to is null or m.played_at < p_to + 1)
       and (p_patch is null or o.patch_id = p_patch)
  ),
  scopes(scope, min_count) as (values ('item_level', 1), ('complete', 6)),
  scoped as (select s.scope, o.* from scopes s join obs o on o.verified_count >= s.min_count),
  tot as (
    select scope, count(*)::int n, count(distinct user_id)::int users,
           count(*) filter (where won)::int wins
      from scoped group by scope
  ),
  slots as (
    select s.scope, o.id, o.user_id, o.won, u.item_id, u.pos
      from scoped s join obs o on o.id = s.id
      cross join lateral unnest(o.slots) with ordinality as u(item_id, pos)
     where u.item_id is not null
  ),
  per_item as (
    select scope, item_id,
           count(distinct id)::int matches,
           count(distinct user_id)::int players,
           count(distinct id) filter (where won)::int wins
      from slots group by scope, item_id
  ),
  per_slot as (
    select scope, item_id, jsonb_object_agg(pos::text, n) dist
      from (select scope, item_id, pos, count(*)::int n from slots group by scope, item_id, pos) x
     group by scope, item_id
  )
  select jsonb_object_agg(s.scope,
    case
      -- Never let a caller lower the privacy threshold by passing p_min_users < 5.
      when coalesce(t.users, 0) < greatest(coalesce(p_min_users, 5), 5) then
        jsonb_build_object('eligible', coalesce(t.n, 0), 'users', coalesce(t.users, 0), 'suppressed', true, 'items', '[]'::jsonb)
      else
        jsonb_build_object('eligible', t.n, 'users', t.users, 'wins', t.wins, 'suppressed', false,
          'items', coalesce((
            select jsonb_agg(jsonb_build_object(
                     'item_id', p.item_id, 'slug', i.slug, 'matches', p.matches,
                     'players', p.players, 'wins', p.wins,
                     'pick_rate', round(p.players * 100.0 / nullif(t.users, 0), 1), 'slots', sl.dist)
                   order by p.players desc, i.slug)
              from per_item p
              join per_slot sl on sl.scope = p.scope and sl.item_id = p.item_id
              join public.items i on i.id = p.item_id
             where p.scope = s.scope
          ), '[]'::jsonb))
    end)
  from scopes s
  left join tot t on t.scope = s.scope
$$;

revoke all on function public.hero_item_usage(uuid, date, date, uuid, int) from public, anon;
grant execute on function public.hero_item_usage(uuid, date, date, uuid, int) to authenticated;

-- Rollback: restore the function definition from 20261020b_item_level_observations.sql.
