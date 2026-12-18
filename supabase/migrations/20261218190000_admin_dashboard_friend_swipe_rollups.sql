-- Extend the existing read-only Admin Dashboard RPC with Find Your Friend rollups.
-- Swipe actions remain in friend_swipes; no duplicate activity events or new indexes are needed.

create or replace function public.admin_dashboard_extras()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  t0  timestamptz := date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';
  w7  timestamptz;
  w14 timestamptz;
  w30 timestamptz;
  d0  timestamp := date_trunc('day', now() at time zone 'Asia/Bangkok');
  r   jsonb;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  w7  := t0 - interval '6 days';
  w14 := t0 - interval '13 days';
  w30 := t0 - interval '29 days';

  with ev as materialized (
    select e.user_id, e.created_at,
           case
             when e.event_type = 'ai_coach_used' then 'ai_coach'
             when e.event_type like 'draft\_%' escape '\\' then 'draft'
             when e.event_type like 'tier\_list\_%' escape '\\' then 'tier_list'
             when e.event_type = 'hero_viewed' then 'hero'
             when e.event_type = 'stats_viewed' then 'stats'
             when e.event_type = 'matchup_viewed' then 'matchup'
             when e.event_type = 'counter_pick_used' then 'counter_pick'
             when e.event_type like 'match\_%' escape '\\' then 'match_analysis'
             else e.event_type
           end as feature
    from public.user_activity_events e
    where e.created_at >= w30
  ),
  sw as materialized (
    select fs.actor_id, fs.created_at
    from public.friend_swipes fs
    where fs.created_at >= w30
      and fs.created_at < t0 + interval '1 day'
  )
  select jsonb_build_object(
    'daily', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', to_char(s.d, 'YYYY-MM-DD'),
          'users', coalesce(u.users, 0),
          'activities', coalesce(x.acts, 0) + coalesce(y.acts, 0)
        ) order by s.d
      )
      from generate_series(d0 - interval '13 days', d0, interval '1 day') as s(d)
      left join (
        select (ev.created_at at time zone 'Asia/Bangkok')::date as day, count(*) as acts
        from ev
        where ev.created_at >= w14
        group by 1
      ) x on x.day = s.d::date
      left join (
        select (sw.created_at at time zone 'Asia/Bangkok')::date as day, count(*) as acts
        from sw
        where sw.created_at >= w14
        group by 1
      ) y on y.day = s.d::date
      left join (
        select people.day, count(distinct people.user_id) as users
        from (
          select (ev.created_at at time zone 'Asia/Bangkok')::date as day, ev.user_id
          from ev
          where ev.created_at >= w14
          union
          select (sw.created_at at time zone 'Asia/Bangkok')::date as day, sw.actor_id as user_id
          from sw
          where sw.created_at >= w14
        ) people
        group by people.day
      ) u on u.day = s.d::date
    ), '[]'::jsonb),
    'yesterday', (
      select jsonb_build_object('active_users', count(distinct ev.user_id), 'activities', count(*))
      from ev
      where ev.created_at >= t0 - interval '1 day' and ev.created_at < t0
    ),
    'prev7', (
      select jsonb_build_object('active_users', count(distinct ev.user_id), 'activities', count(*))
      from ev
      where ev.created_at >= w14 and ev.created_at < w7
    ),
    'feature_users', coalesce((
      select jsonb_agg(jsonb_build_object('feature', f.feature, 'today', f.u0, 'd7', f.u7, 'd30', f.u30) order by f.u30 desc)
      from (
        select ev.feature,
               count(distinct ev.user_id) filter (where ev.created_at >= t0) as u0,
               count(distinct ev.user_id) filter (where ev.created_at >= w7) as u7,
               count(distinct ev.user_id) as u30
        from ev
        group by ev.feature
      ) f
    ), '[]'::jsonb),
    'created', jsonb_build_object(
      'combo', (
        select jsonb_build_object(
          'today', count(*) filter (where c.created_at >= t0),
          'd7', count(*) filter (where c.created_at >= w7),
          'd30', count(*),
          'users_today', count(distinct c.owner_id) filter (where c.created_at >= t0),
          'users_d7', count(distinct c.owner_id) filter (where c.created_at >= w7),
          'users_d30', count(distinct c.owner_id)
        )
        from public.user_combos c
        where c.owner_id is not null and c.created_at >= w30
      ),
      'build', (
        select jsonb_build_object(
          'today', count(*) filter (where b.created_at >= t0),
          'd7', count(*) filter (where b.created_at >= w7),
          'd30', count(*),
          'users_today', count(distinct b.owner_id) filter (where b.created_at >= t0),
          'users_d7', count(distinct b.owner_id) filter (where b.created_at >= w7),
          'users_d30', count(distinct b.owner_id)
        )
        from public.user_builds b
        where b.created_at >= w30
      )
    ),
    'totals', jsonb_build_object(
      'users', (select count(*) from public.profiles),
      'drafts', (select count(*) from public.saved_drafts),
      'public_drafts', (select count(*) from public.community_drafts d where not d.hidden),
      'tier_lists', (select count(*) from public.user_tier_lists),
      'public_tier_lists', (select count(*) from public.community_tier_lists t where not t.hidden),
      'combos', (select count(*) from public.user_combos c where c.owner_id is not null),
      'builds', (select count(*) from public.user_builds),
      'matches', (select count(*) from public.match_results)
    ),
    'moderation', jsonb_build_object(
      'reported_visible', (select count(distinct rp.comment_id) from public.comment_reports rp join public.comments c on c.id = rp.comment_id where not c.hidden),
      'reported_hidden', (select count(distinct rp.comment_id) from public.comment_reports rp join public.comments c on c.id = rp.comment_id where c.hidden),
      'disliked_drafts', (select count(*) from public.community_drafts d where not d.hidden and d.dislike_count >= 5 and d.dislike_count > d.like_count),
      'disliked_tier_lists', (select count(*) from public.community_tier_lists t where not t.hidden and t.dislike_count >= 5 and t.dislike_count > t.like_count),
      'hidden_drafts', (select count(*) from public.community_drafts d where d.hidden),
      'hidden_tier_lists', (select count(*) from public.community_tier_lists t where t.hidden),
      'hidden_combos', (select count(*) from public.user_combos c where c.hidden),
      'hidden_builds', (select count(*) from public.user_builds b where b.hidden)
    ),
    'friend_swipes', (
      select jsonb_build_object(
        'today', jsonb_build_object(
          'total', count(*) filter (where sw.created_at >= t0 and sw.created_at < t0 + interval '1 day'),
          'users', count(distinct sw.actor_id) filter (where sw.created_at >= t0 and sw.created_at < t0 + interval '1 day')
        ),
        'yesterday', jsonb_build_object(
          'total', count(*) filter (where sw.created_at >= t0 - interval '1 day' and sw.created_at < t0),
          'users', count(distinct sw.actor_id) filter (where sw.created_at >= t0 - interval '1 day' and sw.created_at < t0)
        ),
        'prev7', jsonb_build_object(
          'total', count(*) filter (where sw.created_at >= w14 and sw.created_at < w7),
          'users', count(distinct sw.actor_id) filter (where sw.created_at >= w14 and sw.created_at < w7)
        ),
        'd7', jsonb_build_object(
          'total', count(*) filter (where sw.created_at >= w7),
          'users', count(distinct sw.actor_id) filter (where sw.created_at >= w7)
        ),
        'd30', jsonb_build_object(
          'total', count(*),
          'users', count(distinct sw.actor_id)
        )
      )
      from sw
    )
  ) into r;
  return r;
end;
$function$;
