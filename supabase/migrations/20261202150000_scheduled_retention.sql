-- Scheduled data retention with Supabase Cron (pg_cron, included in the Free plan). Security review 2026-12-02:
-- purge_old_user_activity() existed but was never scheduled, so user_activity_events (8.7k rows and growing) and old
-- notifications only ever grew toward the 500 MB Free database limit.
-- One daily job at 20:17 UTC (03:17 Bangkok, quietest hour) runs public.run_daily_retention():
--   - user_activity_events older than 90 days (the existing purge_old_user_activity(90); admin dashboard reads <= 30 days)
--   - notifications already read and older than 90 days; unread ones older than 180 days
--   - guide upload counters older than 14 days (20261202120000) and push jobs older than 30 days (20261202130000)
--   - cron's own run log older than 7 days (Supabase recommends trimming cron.job_run_details)
-- The function is not callable by any client role; cron runs it as the job owner (postgres).
-- Rollback: select cron.unschedule('rovlab-daily-retention'); drop function public.run_daily_retention();

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;

create or replace function public.run_daily_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_activity bigint;
  v_read bigint;
  v_unread bigint;
  v_uploads bigint;
  v_jobs bigint;
  v_cron bigint;
begin
  if auth.uid() is not null then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;

  v_activity := public.purge_old_user_activity(90);

  delete from public.notifications where read_at is not null and created_at < now() - interval '90 days';
  get diagnostics v_read = row_count;
  delete from public.notifications where read_at is null and created_at < now() - interval '180 days';
  get diagnostics v_unread = row_count;

  delete from public.guide_upload_usage where day < v_today - 14;
  get diagnostics v_uploads = row_count;
  delete from public.guide_upload_usage_global where day < v_today - 14;

  delete from public.push_jobs where created_at < now() - interval '30 days';
  get diagnostics v_jobs = row_count;

  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics v_cron = row_count;

  return jsonb_build_object('activity', v_activity, 'notifications_read', v_read, 'notifications_unread', v_unread,
    'upload_counters', v_uploads, 'push_jobs', v_jobs, 'cron_log', v_cron);
end
$fn$;

revoke all on function public.run_daily_retention() from public, anon, authenticated, service_role;

select cron.schedule('rovlab-daily-retention', '17 20 * * *', $cron$select public.run_daily_retention()$cron$);
