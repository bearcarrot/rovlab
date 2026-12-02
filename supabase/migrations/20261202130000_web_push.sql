-- Web Push (docs/MOBILE_APP_PLAN.md phase 3; docs/WEB_PUSH.md). Decided scope: replies/mentions on a member's comments,
-- and admin announcements that an admin chooses to push (button in /admin/announcements, at most 3 per 24 hours).
-- Free tier: a job is queued only when the recipient has at least one subscribed device, so members without push cost
-- nothing. One Edge Function invocation per job (pg_net, async: never slows down posting a comment).
--
-- Flow: notifications insert (reply/mention) or admin_push_announcement() -> push_enqueue() -> push_jobs row (unique per
-- kind+ref, so a retry never sends twice) -> net.http_post to the `push` Edge Function with a shared secret from Vault
-- -> push_claim_job() (atomic claim, returns payload + devices) -> Web Push (RFC 8291/8292) -> push_finish_job()
-- (drops expired devices, 404/410).
-- Secrets live in Vault, never in this repo: push_webhook_secret (random, made here), push_function_url, and the VAPID key
-- pair (made by the Edge Function on first use through push_vapid_init()).
-- Tables have no client access; members use the RPCs below. Service functions are service_role only.
-- Rollback: drop trigger notifications_push on public.notifications; drop function public.notifications_push_trg(),
--   public.admin_push_announcement(uuid), public.push_enqueue(text, uuid, uuid), public.push_claim_job(bigint, uuid),
--   public.push_finish_job(bigint, uuid[], uuid[], uuid[], boolean), public.push_webhook_secret(), public.push_vapid_keys(),
--   public.push_vapid_init(text, text), public.save_push_subscription(text, text, text, text),
--   public.delete_push_subscription(text), public.get_push_settings(), public.set_push_preferences(boolean, boolean),
--   public.push_endpoint_ok(text); drop table public.push_jobs, public.push_preferences, public.push_subscriptions;
--   delete from vault.secrets where name like 'push\_%';

-- ---------------------------------------------------------------------------------------------
-- 1. Tables (no client access)
-- ---------------------------------------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  lang text not null default 'th' check (lang in ('th', 'en')),
  failures integer not null default 0,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

create table if not exists public.push_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  replies boolean not null default true,
  announcements boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.push_jobs (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('notification', 'announcement')),
  ref_id uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  finished_at timestamptz,
  sent integer not null default 0,
  failed integer not null default 0,
  removed integer not null default 0,
  unique (kind, ref_id)
);
create index if not exists push_jobs_created_idx on public.push_jobs (created_at);

alter table public.push_subscriptions enable row level security;
alter table public.push_preferences enable row level security;
alter table public.push_jobs enable row level security;
revoke all on table public.push_subscriptions, public.push_preferences, public.push_jobs from anon, authenticated;
drop policy if exists "no client access" on public.push_subscriptions;
drop policy if exists "no client access" on public.push_preferences;
drop policy if exists "no client access" on public.push_jobs;
create policy "no client access" on public.push_subscriptions for all to anon, authenticated using (false) with check (false);
create policy "no client access" on public.push_preferences for all to anon, authenticated using (false) with check (false);
create policy "no client access" on public.push_jobs for all to anon, authenticated using (false) with check (false);

-- ---------------------------------------------------------------------------------------------
-- 2. Member RPCs
-- ---------------------------------------------------------------------------------------------

-- Push services of the browsers we support (Chrome/Edge/Samsung/Brave = FCM, Firefox, Safari/iOS, Edge on Windows = WNS).
-- The Edge Function only ever POSTs to these hosts (same list in supabase/functions/push/webpush.ts), so a member cannot
-- turn it into a request proxy (SSRF).
create or replace function public.push_endpoint_ok(p text)
returns boolean
language sql
immutable
set search_path = ''
as $fn$
  select coalesce(
    char_length(p) <= 1024
    and p ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[][A-Za-z0-9._~:/?#@!$&()*+,;=%-]+$',
    false)
$fn$;
revoke all on function public.push_endpoint_ok(text) from public, anon, authenticated, service_role;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_lang text default 'th')
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using message = 'กรุณาเข้าสู่ระบบ', detail = 'UNAUTHENTICATED', errcode = 'P0001';
  end if;
  if not public.push_endpoint_ok(p_endpoint)
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{86,88}={0,2}$'
     or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{21,24}={0,2}$' then
    raise exception using message = 'เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน', detail = 'INVALID_SUBSCRIPTION', errcode = 'P0001';
  end if;

  -- The endpoint belongs to one browser profile: if another account signs in on it, the device moves to that account.
  insert into public.push_subscriptions as s (user_id, endpoint, p256dh, auth, lang)
  values (v_uid, p_endpoint, p_p256dh, p_auth, case when p_lang = 'en' then 'en' else 'th' end)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang,
        failures = 0, last_seen_at = now();

  -- keep the 10 most recently used devices per member
  delete from public.push_subscriptions s
   where s.user_id = v_uid
     and s.id not in (select k.id from public.push_subscriptions k where k.user_id = v_uid order by k.last_seen_at desc limit 10);
end
$fn$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $fn$
  delete from public.push_subscriptions where user_id = auth.uid() and endpoint = p_endpoint;
$fn$;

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
  )
$fn$;

create or replace function public.set_push_preferences(p_replies boolean, p_announcements boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if auth.uid() is null then
    raise exception using message = 'กรุณาเข้าสู่ระบบ', detail = 'UNAUTHENTICATED', errcode = 'P0001';
  end if;
  insert into public.push_preferences as p (user_id, replies, announcements)
  values (auth.uid(), coalesce(p_replies, true), coalesce(p_announcements, true))
  on conflict (user_id) do update set replies = excluded.replies, announcements = excluded.announcements, updated_at = now();
end
$fn$;

revoke all on function public.save_push_subscription(text, text, text, text), public.delete_push_subscription(text),
  public.get_push_settings(), public.set_push_preferences(boolean, boolean) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text), public.delete_push_subscription(text),
  public.get_push_settings(), public.set_push_preferences(boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Queue (internal) and triggers
-- ---------------------------------------------------------------------------------------------

do $do$
begin
  if not exists (select 1 from vault.secrets where name = 'push_webhook_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_webhook_secret',
      'Shared secret: push_enqueue() (pg_net) -> push Edge Function');
  end if;
  if not exists (select 1 from vault.secrets where name = 'push_function_url') then
    perform vault.create_secret('https://mttcdaiwuasnkqlxbeqs.supabase.co/functions/v1/push', 'push_function_url',
      'URL of the push Edge Function called by push_enqueue()');
  end if;
end
$do$;

-- Returns true when a new job was queued. A second call for the same (kind, ref) does nothing.
create or replace function public.push_enqueue(p_kind text, p_ref uuid, p_by uuid default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_job bigint;
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_url is null or v_secret is null then
    return false;
  end if;
  insert into public.push_jobs (kind, ref_id, created_by) values (p_kind, p_ref, p_by)
  on conflict (kind, ref_id) do nothing
  returning id into v_job;
  if v_job is null then
    return false;
  end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('job', v_job),
    params := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret),
    timeout_milliseconds := 15000
  );
  return true;
end
$fn$;
revoke all on function public.push_enqueue(text, uuid, uuid) from public, anon, authenticated, service_role;

-- Reply / mention -> push, only when the member has a device and has not turned replies off.
-- Never blocks the comment: any error here is downgraded to a warning.
create or replace function public.notifications_push_trg()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if new.type in ('reply', 'mention')
     and exists (select 1 from public.push_subscriptions s where s.user_id = new.user_id)
     and coalesce((select p.replies from public.push_preferences p where p.user_id = new.user_id), true) then
    begin
      perform public.push_enqueue('notification', new.id, null);
    exception when others then
      raise warning 'push_enqueue failed: %', sqlerrm;
    end;
  end if;
  return null;
end
$fn$;
revoke all on function public.notifications_push_trg() from public, anon, authenticated, service_role;

drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push
  after insert on public.notifications
  for each row execute function public.notifications_push_trg();

-- Admin: push a live announcement to every device that has announcements on. Once per announcement, 3 per 24 hours.
create or replace function public.admin_push_announcement(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  a public.announcements%rowtype;
  v_devices bigint;
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  select * into a from public.announcements where id = p_id;
  if not found then
    raise exception using message = 'ไม่พบประกาศนี้', detail = 'NOT_FOUND', errcode = 'P0001';
  end if;
  if a.status <> 'published' or (a.starts_at is not null and a.starts_at > now()) or (a.ends_at is not null and a.ends_at <= now()) then
    raise exception using message = 'ส่งแจ้งเตือนได้เฉพาะประกาศที่กำลังแสดงอยู่', detail = 'NOT_LIVE', errcode = 'P0001';
  end if;
  if exists (select 1 from public.push_jobs j where j.kind = 'announcement' and j.ref_id = p_id) then
    raise exception using message = 'ประกาศนี้ส่งแจ้งเตือนไปแล้ว', detail = 'ALREADY_SENT', errcode = 'P0001';
  end if;
  if (select count(*) from public.push_jobs j where j.kind = 'announcement' and j.created_at > now() - interval '24 hours') >= 3 then
    raise exception using message = 'ส่งแจ้งเตือนประกาศได้ไม่เกิน 3 ครั้งต่อ 24 ชั่วโมง', detail = 'RATE_LIMITED', errcode = 'P0001';
  end if;
  select count(*) into v_devices from public.push_subscriptions s
   where coalesce((select p.announcements from public.push_preferences p where p.user_id = s.user_id), true);
  if not public.push_enqueue('announcement', p_id, auth.uid()) then
    raise exception using message = 'ระบบแจ้งเตือนยังไม่พร้อมใช้งาน', detail = 'PUSH_UNAVAILABLE', errcode = 'P0001';
  end if;
  return jsonb_build_object('devices', v_devices);
end
$fn$;
revoke all on function public.admin_push_announcement(uuid) from public, anon;
grant execute on function public.admin_push_announcement(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Service functions for the push Edge Function (service_role only)
-- ---------------------------------------------------------------------------------------------

create or replace function public.push_webhook_secret()
returns text
language sql
stable
security definer
set search_path = ''
as $fn$
  select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret'
$fn$;

create or replace function public.push_vapid_keys()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $fn$
  select case when pub is null or priv is null then null else jsonb_build_object('public', pub, 'private', priv) end
  from (select
    (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_public') pub,
    (select decrypted_secret from vault.decrypted_secrets where name = 'push_vapid_private') priv) k
$fn$;

-- First caller wins: concurrent cold starts all end up with the same stored pair.
create or replace function public.push_vapid_init(p_public text, p_private text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('push_vapid_init'));
  v := public.push_vapid_keys();
  if v is not null then
    return v;
  end if;
  if coalesce(p_public, '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_private, '') = '' then
    raise exception using message = 'invalid VAPID key', detail = 'INVALID_KEY', errcode = 'P0001';
  end if;
  perform vault.create_secret(p_public, 'push_vapid_public', 'VAPID public key (applicationServerKey)');
  perform vault.create_secret(p_private, 'push_vapid_private', 'VAPID private key (JWK), used only by the push Edge Function');
  return jsonb_build_object('public', p_public, 'private', p_private);
end
$fn$;

-- Claims a job (first page) or reads the next page of devices (p_after = last device id of the previous page).
-- Returns null when the job does not exist or was already claimed by another invocation.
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

-- Records one page of results. 404/410 devices are removed; a device that keeps failing is removed after 10 tries.
create or replace function public.push_finish_job(p_job bigint, p_ok uuid[], p_gone uuid[], p_failed uuid[], p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  delete from public.push_subscriptions where id = any(coalesce(p_gone, '{}'));
  update public.push_subscriptions set failures = 0, last_seen_at = now() where id = any(coalesce(p_ok, '{}')) and failures > 0;
  update public.push_subscriptions set failures = failures + 1 where id = any(coalesce(p_failed, '{}'));
  delete from public.push_subscriptions where id = any(coalesce(p_failed, '{}')) and failures >= 10;
  update public.push_jobs
     set sent = sent + coalesce(cardinality(p_ok), 0),
         failed = failed + coalesce(cardinality(p_failed), 0),
         removed = removed + coalesce(cardinality(p_gone), 0),
         finished_at = case when p_done then now() else finished_at end
   where id = p_job;
end
$fn$;

revoke all on function public.push_webhook_secret(), public.push_vapid_keys(), public.push_vapid_init(text, text),
  public.push_claim_job(bigint, uuid), public.push_finish_job(bigint, uuid[], uuid[], uuid[], boolean)
  from public, anon, authenticated;
grant execute on function public.push_webhook_secret(), public.push_vapid_keys(), public.push_vapid_init(text, text),
  public.push_claim_job(bigint, uuid), public.push_finish_job(bigint, uuid[], uuid[], uuid[], boolean)
  to service_role;

notify pgrst, 'reload schema';
