-- Admin Alerts (#542; docs/WEB_PUSH.md): Web Push to admins when something needs review. Built on the existing push queue,
-- sender, VAPID keys and service worker (20261202130000_web_push.sql): no new stack, no Worker, no polling.
--
-- Recipients: admin and super_admin only (public.admin_users, same rule as public.is_admin()); moderators are NOT included.
-- Checked in the database three times: when the event is queued (someone must be able to receive it), when the Edge Function
-- claims the job (live role join, so a demoted admin stops at once) and in the RPC that turns the preference on.
-- The client never sends a recipient list. push_jobs / push_subscriptions / push_preferences stay closed to clients.
--
-- Events (the same queues as admin_menu_counts(), plus comment reports):
--   admin_comment_report  comment_reports insert                      -> /heroes/:slug?c=:comment  (or /admin)
--   admin_content_report  community_content_reports insert, 'new'      -> /admin?tab=reports
--   admin_rank_request    rank_verification_requests insert, 'pending' -> /admin?tab=rank
--   admin_contact         contact_messages insert, 'new'               -> /admin?tab=contact
-- Payload carries the event, a pending count and (comment report only) hero slug + comment id. Never an email, a name,
-- message text or profile data. Verified Creator has no request flow (admins grant it), so it has no event.
--
-- Dedupe: push_jobs is unique per (kind, ref_id), so a retry or a second trigger never queues the same row twice.
-- Rate limit: at most one push per kind per 10 minutes and 12 admin pushes per hour in total (serialized by an advisory
-- lock). A push states how many items are pending at send time, so skipped events are covered by the next one and by the
-- badge counts in /admin. A job is only queued when an admin with Admin Alerts on has at least one device.
-- Admin Alerts default OFF (opt-in): an admin who turned push on for replies is not surprised by a moderation stream.
--
-- Never blocks the user's action (report, contact form, rank request): any error is downgraded to a warning.
-- Rollback: drop trigger comment_reports_admin_push on public.comment_reports;
--   drop trigger content_reports_admin_push on public.community_content_reports;
--   drop trigger rank_requests_admin_push on public.rank_verification_requests;
--   drop trigger contact_messages_admin_push on public.contact_messages;
--   drop function public.admin_alert_trg(), public.admin_alert_enqueue(text, uuid), public.push_claim_admin_alert(public.push_jobs),
--   public.set_admin_push_alerts(boolean); alter table public.push_preferences drop column admin_alerts;
--   delete from public.push_jobs where kind like 'admin\_%';
--   alter table public.push_jobs drop constraint push_jobs_kind_check,
--     add constraint push_jobs_kind_check check (kind in ('notification', 'announcement'));
--   then restore push_claim_job() and get_push_settings() from 20261202130000_web_push.sql.

-- ---------------------------------------------------------------------------------------------
-- 1. Kinds and preference
-- ---------------------------------------------------------------------------------------------

alter table public.push_jobs drop constraint if exists push_jobs_kind_check;
alter table public.push_jobs add constraint push_jobs_kind_check
  check (kind in ('notification', 'announcement', 'admin_comment_report', 'admin_content_report', 'admin_rank_request', 'admin_contact'));

alter table public.push_preferences add column if not exists admin_alerts boolean not null default false;

-- Same shape as before; adminAlerts is added for admins only, so members never see the key.
create or replace function public.get_push_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select jsonb_build_object(
    'replies', coalesce((select p.replies from public.push_preferences p where p.user_id = auth.uid()), true),
    'announcements', coalesce((select p.announcements from public.push_preferences p where p.user_id = auth.uid()), true),
    'devices', (select count(*) from public.push_subscriptions s where s.user_id = auth.uid())
  ) || case when public.is_admin()
         then jsonb_build_object('adminAlerts', coalesce((select p.admin_alerts from public.push_preferences p where p.user_id = auth.uid()), false))
         else '{}'::jsonb end
$fn$;

-- Admins only. set_push_preferences(boolean, boolean) is untouched and never writes admin_alerts.
create or replace function public.set_admin_push_alerts(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if auth.uid() is null then
    raise exception using message = 'กรุณาเข้าสู่ระบบ', detail = 'UNAUTHENTICATED', errcode = 'P0001';
  end if;
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  insert into public.push_preferences as p (user_id, admin_alerts)
  values (auth.uid(), coalesce(p_enabled, false))
  on conflict (user_id) do update set admin_alerts = excluded.admin_alerts, updated_at = now();
end
$fn$;

revoke all on function public.set_admin_push_alerts(boolean) from public, anon;
grant execute on function public.set_admin_push_alerts(boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2. Queueing (internal): recipients, dedupe, rate limit
-- ---------------------------------------------------------------------------------------------

-- Returns true when a job was queued. Everything that says "no" returns false quietly.
create or replace function public.admin_alert_enqueue(p_kind text, p_ref uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if p_kind not in ('admin_comment_report', 'admin_content_report', 'admin_rank_request', 'admin_contact') then
    return false;
  end if;

  -- 1) an admin with Admin Alerts on and at least one device must exist, otherwise nothing is queued (no DB write, no invocation)
  if not exists (
    select 1
      from public.push_subscriptions s
      join public.push_preferences pp on pp.user_id = s.user_id and pp.admin_alerts
      join public.admin_users a on a.user_id = s.user_id and a.role in ('admin', 'super_admin')
  ) then
    return false;
  end if;

  -- 2) one check at a time per kind, so two simultaneous inserts cannot both pass the limits below
  perform pg_advisory_xact_lock(hashtext('admin_alert:' || p_kind));

  -- 3) at most one push per kind per 10 minutes
  if exists (select 1 from public.push_jobs j where j.kind = p_kind and j.created_at > now() - interval '10 minutes') then
    return false;
  end if;

  -- 4) at most 12 admin pushes per hour in total
  if (select count(*) from public.push_jobs j
       where j.kind in ('admin_comment_report', 'admin_content_report', 'admin_rank_request', 'admin_contact')
         and j.created_at > now() - interval '1 hour') >= 12 then
    return false;
  end if;

  -- (kind, ref_id) is unique: the same row never queues twice
  return public.push_enqueue(p_kind, p_ref, null);
end
$fn$;

-- One trigger function for the four tables; the kind comes from the trigger argument. Never blocks the insert.
create or replace function public.admin_alert_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  begin
    perform public.admin_alert_enqueue(tg_argv[0], new.id);
  exception when others then
    raise warning 'admin_alert_enqueue failed: %', sqlerrm;
  end;
  return null;
end
$fn$;

revoke all on function public.admin_alert_enqueue(text, uuid), public.admin_alert_trg()
  from public, anon, authenticated, service_role;

drop trigger if exists comment_reports_admin_push on public.comment_reports;
create trigger comment_reports_admin_push
  after insert on public.comment_reports
  for each row execute function public.admin_alert_trg('admin_comment_report');

drop trigger if exists content_reports_admin_push on public.community_content_reports;
create trigger content_reports_admin_push
  after insert on public.community_content_reports
  for each row when (new.status = 'new') execute function public.admin_alert_trg('admin_content_report');

drop trigger if exists rank_requests_admin_push on public.rank_verification_requests;
create trigger rank_requests_admin_push
  after insert on public.rank_verification_requests
  for each row when (new.status = 'pending') execute function public.admin_alert_trg('admin_rank_request');

drop trigger if exists contact_messages_admin_push on public.contact_messages;
create trigger contact_messages_admin_push
  after insert on public.contact_messages
  for each row when (new.status = 'new') execute function public.admin_alert_trg('admin_contact');

-- ---------------------------------------------------------------------------------------------
-- 3. Claim (service_role, called by the push Edge Function through push_claim_job)
-- ---------------------------------------------------------------------------------------------

-- Payload and devices for one admin alert job. Re-checks everything at send time: the item must still be waiting
-- (already handled -> nothing is sent), the device owner must still be admin/super_admin and still have Admin Alerts on.
create or replace function public.push_claim_admin_alert(j public.push_jobs)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_payload jsonb;
  v_targets jsonb;
begin
  if j.kind = 'admin_comment_report' then
    select jsonb_build_object('event', 'comment_report', 'hero', c.hero_slug, 'comment', c.id)
      into v_payload
      from public.comment_reports r
      join public.comments c on c.id = r.comment_id
     where r.id = j.ref_id and coalesce(c.hidden, false) = false;
  elsif j.kind = 'admin_content_report' then
    select jsonb_build_object('event', 'content_report',
             'pending', (select count(*) from public.community_content_reports where status = 'new'))
      into v_payload
      from public.community_content_reports r
     where r.id = j.ref_id and r.status = 'new';
  elsif j.kind = 'admin_rank_request' then
    select jsonb_build_object('event', 'rank_request',
             'pending', (select count(*) from public.rank_verification_requests where status = 'pending'))
      into v_payload
      from public.rank_verification_requests q
     where q.id = j.ref_id and q.status = 'pending';
  elsif j.kind = 'admin_contact' then
    select jsonb_build_object('event', 'contact_message',
             'pending', (select count(*) from public.contact_messages where status = 'new'))
      into v_payload
      from public.contact_messages m
     where m.id = j.ref_id and m.status = 'new';
  end if;

  select coalesce(jsonb_agg(t.obj order by t.id), '[]'::jsonb)
    into v_targets
    from (select s.id, jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'lang', s.lang) obj
            from public.push_subscriptions s
           where v_payload is not null
             and exists (select 1 from public.admin_users a where a.user_id = s.user_id and a.role in ('admin', 'super_admin'))
             and coalesce((select pp.admin_alerts from public.push_preferences pp where pp.user_id = s.user_id), false)
           order by s.id
           limit 100) t;

  return jsonb_build_object('kind', j.kind, 'payload', v_payload, 'targets', v_targets, 'more', false);
end
$fn$;
revoke all on function public.push_claim_admin_alert(public.push_jobs) from public, anon, authenticated, service_role;

-- push_claim_job(): unchanged except the admin alert branch right after the claim.
create or replace function public.push_claim_job(p_job bigint, p_after uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  j public.push_jobs%rowtype;
  v_payload jsonb;
  v_targets jsonb;
  v_count integer;
  v_page constant integer := 500;
begin
  if p_after is null then
    update public.push_jobs set claimed_at = now() where id = p_job and claimed_at is null returning * into j;
  else
    select * into j from public.push_jobs where id = p_job and claimed_at is not null and finished_at is null;
  end if;
  if not found then
    return null;
  end if;

  if j.kind not in ('notification', 'announcement') then
    return public.push_claim_admin_alert(j);
  end if;

  if j.kind = 'notification' then
    select jsonb_build_object('type', n.type, 'actor', coalesce(nullif(btrim(p.display_name), ''), p.handle, ''),
             'excerpt', left(regexp_replace(c.body, '\s+', ' ', 'g'), 140), 'hero', n.hero_slug, 'comment', n.comment_id)
      into v_payload
      from public.notifications n
      join public.profiles p on p.id = n.actor_id
      left join public.comments c on c.id = n.comment_id
     where n.id = j.ref_id and n.read_at is null and coalesce(c.hidden, false) = false;
    select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'lang', s.lang) order by s.id), '[]'::jsonb)
      into v_targets
      from public.push_subscriptions s
      join public.notifications n on n.user_id = s.user_id
     where n.id = j.ref_id and v_payload is not null
       and coalesce((select pp.replies from public.push_preferences pp where pp.user_id = s.user_id), true);
    return jsonb_build_object('kind', j.kind, 'payload', v_payload, 'targets', v_targets, 'more', false);
  end if;

  select jsonb_build_object('id', a.id, 'title', a.title, 'excerpt', left(regexp_replace(a.content, '\s+', ' ', 'g'), 140),
           'priority', a.priority)
    into v_payload
    from public.announcements a
   where a.id = j.ref_id and a.status = 'published' and (a.ends_at is null or a.ends_at > now());
  select coalesce(jsonb_agg(t.obj order by t.id), '[]'::jsonb), count(*)
    into v_targets, v_count
    from (select s.id, jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'lang', s.lang) obj
            from public.push_subscriptions s
           where v_payload is not null
             and (p_after is null or s.id > p_after)
             and coalesce((select pp.announcements from public.push_preferences pp where pp.user_id = s.user_id), true)
           order by s.id
           limit v_page) t;
  return jsonb_build_object('kind', j.kind, 'payload', v_payload, 'targets', v_targets, 'more', v_count = v_page);
end
$fn$;

notify pgrst, 'reload schema';
