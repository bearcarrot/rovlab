-- Admin Dashboard: yesterday's new users + Coach AI usage (Issue #502 item 5). READ-ONLY, additive.
-- NOT APPLIED. Review, dry-run inside a rolled-back transaction, then apply.
--
-- Definition: "yesterday" = the previous calendar day in Asia/Bangkok, [00:00:00, 24:00:00) i.e. 00:00:00-23:59:59.
-- (Thailand has no DST, so subtracting one day from the Bangkok midnight is exact.)
-- Sources (existing data only, no new table, no new tracking events, no policy changes):
--   new_users      = profiles created in that window (same source as admin_activity_summary.new_users)
--   ai_coach       = user_activity_events rows with event_type = 'ai_coach_used'. The client only writes this event after a
--                    successful ai-coach response (src/services/ai.ts), so it counts successful answers, not attempts.
--   ai_coach_users = distinct users behind those events
-- Known limit: the event is written fire-and-forget from the browser, so a closed tab / failed insert can undercount slightly.
-- Separate function on purpose: admin_dashboard_extras() is left untouched. Cost: one indexed range scan on user_activity_events
-- for both Coach AI totals, plus a sequential count over the current small profiles table (3,522 rows at review time); no extra index/write overhead.
create or replace function public.admin_dashboard_yesterday()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t0 timestamptz := date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';
  t1 timestamptz;
  coach_count bigint;
  coach_users bigint;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  t1 := t0 - interval '1 day';
  -- Count successful events and distinct users in the same indexed range scan.
  select count(*), count(distinct e.user_id)
    into coach_count, coach_users
    from public.user_activity_events e
   where e.event_type = 'ai_coach_used'
     and e.created_at >= t1
     and e.created_at < t0;

  return jsonb_build_object(
    'day', to_char((t1 at time zone 'Asia/Bangkok')::date, 'YYYY-MM-DD'),
    'new_users', (select count(*) from public.profiles p where p.created_at >= t1 and p.created_at < t0),
    'ai_coach', coach_count,
    'ai_coach_users', coach_users
  );
end;
$$;
revoke execute on function public.admin_dashboard_yesterday() from public, anon;
grant execute on function public.admin_dashboard_yesterday() to authenticated;
