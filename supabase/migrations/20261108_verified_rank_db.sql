-- Verified Rank, phase 1: database + security only. NOT APPLIED to any database.
-- Additive schema changes. Reuses the existing profiles_protect trigger/function by extending its guard;
-- does not replace existing tables, policies, or trigger wiring.
-- Same model as Verified Creator (20261010_admin_roles_creator_verification.sql) but a separate badge:
--   * active verification lives on profiles (so list RPCs can append it later with no extra query)
--   * request history is private (RLS false, no grants); only SECURITY DEFINER RPCs touch it
--   * clients can never write the new profile columns (trigger), only admin RPCs can
-- Out of scope here: submit flow / Gemini (Edge Function), evidence bucket, list-RPC columns, UI.

-- ===== 1. Active verification on profiles =====
alter table public.profiles add column if not exists verified_rank text;
alter table public.profiles add column if not exists verified_rank_expires_at timestamptz;
alter table public.profiles add column if not exists verified_openid text; -- string on purpose: never a number, keeps leading zeros

alter table public.profiles drop constraint if exists profiles_verified_rank_check;
alter table public.profiles add constraint profiles_verified_rank_check
  check (verified_rank is null or verified_rank in ('supreme', 'immortal', 'glorious_ruler'));
-- OpenID format is intentionally not restricted to digits or a guessed length.
-- Keep it as text; trim outer spaces at the input boundary and cap storage length only.
alter table public.profiles drop constraint if exists profiles_verified_openid_check;
alter table public.profiles add constraint profiles_verified_openid_check
  check (verified_openid is null or (verified_openid = btrim(verified_openid) and char_length(verified_openid) between 1 and 128));
-- rank, expiry and OpenID are always set and cleared together
alter table public.profiles drop constraint if exists profiles_verified_rank_consistent;
alter table public.profiles add constraint profiles_verified_rank_consistent
  check ((verified_rank is null) = (verified_rank_expires_at is null)
     and (verified_rank is null) = (verified_openid is null));

-- One verified OpenID per account, enforced atomically by the database.
create unique index if not exists profiles_verified_openid_key
  on public.profiles (verified_openid) where verified_openid is not null;

-- Only trusted roles (SECURITY DEFINER owner / service) may touch these columns.
-- Not SECURITY DEFINER on purpose: current_user is then the real caller (same trick as trg_profiles_protect).
-- Extend the existing Verified Creator protection trigger instead of adding a second trigger.
-- Keep its current account_status / verified_category protection unchanged.
create or replace function public.trg_profiles_protect()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.verified_category is not null or new.account_status <> 'active'
         or new.verified_rank is not null or new.verified_rank_expires_at is not null or new.verified_openid is not null then
        raise exception using message = 'ไม่อนุญาตให้ตั้งค่าฟิลด์นี้', detail = 'PROTECTED_COLUMN', errcode = 'P0001';
      end if;
    elsif new.verified_category is distinct from old.verified_category
       or new.account_status is distinct from old.account_status
       or new.verified_rank is distinct from old.verified_rank
       or new.verified_rank_expires_at is distinct from old.verified_rank_expires_at
       or new.verified_openid is distinct from old.verified_openid then
      raise exception using message = 'ไม่อนุญาตให้แก้ไขฟิลด์นี้', detail = 'PROTECTED_COLUMN', errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- belt and braces (the trigger above is the real gate)
revoke insert (verified_rank, verified_rank_expires_at, verified_openid) on public.profiles from authenticated, anon;
revoke update (verified_rank, verified_rank_expires_at, verified_openid) on public.profiles from authenticated, anon;

-- ===== 2. Request history (private) =====
create table if not exists public.rank_verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  openid text not null check (openid = btrim(openid) and char_length(openid) between 1 and 128),
  requested_rank text not null check (requested_rank in ('supreme', 'immortal', 'glorious_ruler')),
  evidence_key text not null,                 -- object key in the PRIVATE R2 bucket (never a URL)
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  ai_result jsonb,                            -- advisory only: uid/rank status, risk codes. Never grants anything.
  ai_model text,
  ai_prompt_version text,
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500), -- reject or revoke reason
  reviewed_by uuid,
  reviewed_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
-- a user can have one open request at a time (also blocks concurrent double submits)
create unique index if not exists rank_requests_one_pending_per_user
  on public.rank_verification_requests (user_id) where status = 'pending';
create index if not exists rank_requests_status_created_idx
  on public.rank_verification_requests (status, created_at desc);
create index if not exists rank_requests_user_created_idx
  on public.rank_verification_requests (user_id, created_at desc);

alter table public.rank_verification_requests enable row level security;
drop policy if exists "no client access" on public.rank_verification_requests;
create policy "no client access" on public.rank_verification_requests for all using (false) with check (false);
revoke all on public.rank_verification_requests from anon, authenticated;

-- Append-only audit trail for every decision (approve / reject / revoke / expiry change).
-- Own table instead of admin_audit_log: that table has a CHECK listing every action name, and re-creating it from this
-- migration would risk dropping names added by other migrations. Easy to merge into admin_audit_log later if preferred.
create table if not exists public.rank_verification_events (
  id bigint generated always as identity primary key,
  request_id uuid references public.rank_verification_requests(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid,
  action text not null check (action in ('approve', 'reject', 'revoke', 'set_expiry')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists rank_events_user_idx on public.rank_verification_events (user_id, created_at desc);

alter table public.rank_verification_events enable row level security;
drop policy if exists "no client access" on public.rank_verification_events;
create policy "no client access" on public.rank_verification_events for all using (false) with check (false);
revoke all on public.rank_verification_events from anon, authenticated;

-- ===== 3. Admin RPCs (trusted, audited) =====
create or replace function public.admin_list_rank_requests(
  p_status text default 'pending', p_limit integer default 20, p_offset integer default 0)
returns table(id uuid, user_id uuid, display_name text, handle text, openid text, requested_rank text, status text,
  ai_result jsonb, ai_model text, evidence_key text, decision_reason text, created_at timestamptz,
  reviewed_at timestamptz, expires_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  return query
  select q.id, q.user_id, p.display_name, p.handle, q.openid, q.requested_rank, q.status,
         q.ai_result, q.ai_model, q.evidence_key, q.decision_reason, q.created_at, q.reviewed_at, q.expires_at,
         count(*) over ()
  from public.rank_verification_requests q
  join public.profiles p on p.id = q.user_id
  where p_status is null or q.status = p_status
  order by q.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end $$;

create or replace function public.admin_review_rank_request(
  p_id uuid, p_decision text, p_reason text default null, p_expires_at timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.rank_verification_requests%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception using message = 'การตัดสินไม่ถูกต้อง', detail = 'BAD_DECISION', errcode = 'P0001';
  end if;
  if length(coalesce(v_reason, '')) > 500 then
    raise exception using message = 'ข้อความยาวเกินกำหนด', detail = 'TOO_LONG', errcode = 'P0001';
  end if;

  select * into r from public.rank_verification_requests q where q.id = p_id for update;
  if not found then
    raise exception using message = 'ไม่พบคำขอ', detail = 'NOT_FOUND', errcode = 'P0001';
  end if;
  if r.status <> 'pending' then
    raise exception using message = 'คำขอนี้ถูกพิจารณาไปแล้ว', detail = 'NOT_PENDING', errcode = 'P0001';
  end if;

  if p_decision = 'reject' then
    if v_reason is null then
      raise exception using message = 'ต้องระบุเหตุผล', detail = 'REASON_REQUIRED', errcode = 'P0001';
    end if;
    update public.rank_verification_requests
       set status = 'rejected', decision_reason = v_reason, reviewed_by = auth.uid(), reviewed_at = now()
     where id = p_id;
    insert into public.rank_verification_events (request_id, user_id, actor_id, action, meta)
    values (p_id, r.user_id, auth.uid(), 'reject', jsonb_build_object('reason', v_reason));
    return;
  end if;

  -- approve
  if p_expires_at is null or p_expires_at <= now() then
    raise exception using message = 'ต้องกำหนดวันหมดอายุในอนาคต', detail = 'BAD_EXPIRY', errcode = 'P0001';
  end if;
  -- an account that is still actively verified with a different OpenID must be revoked first
  if exists (select 1 from public.profiles p
             where p.id = r.user_id and p.verified_rank is not null
               and p.verified_rank_expires_at > now() and p.verified_openid is distinct from r.openid) then
    raise exception using message = 'บัญชีนี้ยืนยันด้วย OpenID อื่นอยู่ ต้องถอดป้ายเดิมก่อน', detail = 'OPENID_CONFLICT', errcode = 'P0001';
  end if;
  -- an OpenID still held by an EXPIRED verification on another account does not block a new owner
  update public.profiles
     set verified_rank = null, verified_rank_expires_at = null, verified_openid = null
   where verified_openid = r.openid and id <> r.user_id and verified_rank_expires_at <= now();

  begin
    update public.profiles
       set verified_rank = r.requested_rank, verified_rank_expires_at = p_expires_at, verified_openid = r.openid
     where id = r.user_id;
  exception when unique_violation then
    raise exception using message = 'OpenID นี้ถูกยืนยันกับบัญชีอื่นแล้ว', detail = 'OPENID_TAKEN', errcode = 'P0001';
  end;

  update public.rank_verification_requests
     set status = 'approved', decision_reason = v_reason, reviewed_by = auth.uid(), reviewed_at = now(), expires_at = p_expires_at
   where id = p_id;
  insert into public.rank_verification_events (request_id, user_id, actor_id, action, meta)
  values (p_id, r.user_id, auth.uid(), 'approve',
          jsonb_build_object('rank', r.requested_rank, 'expires_at', p_expires_at, 'reason', v_reason));
end $$;

create or replace function public.admin_revoke_rank(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_req uuid;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) > 500 then
    raise exception using message = 'ต้องระบุเหตุผล (ไม่เกิน 500 ตัวอักษร)', detail = 'REASON_REQUIRED', errcode = 'P0001';
  end if;
  select p.verified_rank into v_old from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception using message = 'ไม่พบผู้ใช้', detail = 'NOT_FOUND', errcode = 'P0001';
  end if;
  if v_old is null then return; end if;

  update public.profiles
     set verified_rank = null, verified_rank_expires_at = null, verified_openid = null
   where id = p_user;

  select q.id into v_req from public.rank_verification_requests q
   where q.user_id = p_user and q.status = 'approved' order by q.reviewed_at desc limit 1;
  if v_req is not null then
    update public.rank_verification_requests set status = 'revoked', decision_reason = v_reason where id = v_req;
  end if;
  insert into public.rank_verification_events (request_id, user_id, actor_id, action, meta)
  values (v_req, p_user, auth.uid(), 'revoke', jsonb_build_object('from', v_old, 'reason', v_reason));
end $$;

create or replace function public.admin_set_rank_expiry(p_user uuid, p_expires_at timestamptz, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old timestamptz;
  v_rank text;
  v_req uuid;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) > 500 then
    raise exception using message = 'ต้องระบุเหตุผล (ไม่เกิน 500 ตัวอักษร)', detail = 'REASON_REQUIRED', errcode = 'P0001';
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    raise exception using message = 'ต้องกำหนดวันหมดอายุในอนาคต (ถอดป้ายทันทีให้ใช้การถอดป้าย)', detail = 'BAD_EXPIRY', errcode = 'P0001';
  end if;
  select p.verified_rank, p.verified_rank_expires_at into v_rank, v_old from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception using message = 'ไม่พบผู้ใช้', detail = 'NOT_FOUND', errcode = 'P0001';
  end if;
  if v_rank is null then
    raise exception using message = 'ผู้ใช้นี้ไม่มีป้ายแรงค์', detail = 'NOT_VERIFIED', errcode = 'P0001';
  end if;

  update public.profiles set verified_rank_expires_at = p_expires_at where id = p_user;
  select q.id into v_req from public.rank_verification_requests q
   where q.user_id = p_user and q.status = 'approved' order by q.reviewed_at desc limit 1;
  if v_req is not null then
    update public.rank_verification_requests set expires_at = p_expires_at where id = v_req;
  end if;
  insert into public.rank_verification_events (request_id, user_id, actor_id, action, meta)
  values (v_req, p_user, auth.uid(), 'set_expiry',
          jsonb_build_object('from', v_old, 'to', p_expires_at, 'reason', v_reason));
end $$;

-- ===== 4. Member read: own latest request (no evidence key, no AI details) =====
create or replace function public.get_my_rank_request()
returns table(id uuid, requested_rank text, status text, decision_reason text, created_at timestamptz, reviewed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select q.id, q.requested_rank, q.status, q.decision_reason, q.created_at, q.reviewed_at
  from public.rank_verification_requests q
  where q.user_id = auth.uid()
  order by q.created_at desc
  limit 1
$$;

-- ===== 5. Least-privilege grants =====
revoke all on function public.admin_list_rank_requests(text, integer, integer) from public, anon;
revoke all on function public.admin_review_rank_request(uuid, text, text, timestamptz) from public, anon;
revoke all on function public.admin_revoke_rank(uuid, text) from public, anon;
revoke all on function public.admin_set_rank_expiry(uuid, timestamptz, text) from public, anon;
revoke all on function public.get_my_rank_request() from public, anon;
grant execute on function public.admin_list_rank_requests(text, integer, integer) to authenticated;
grant execute on function public.admin_review_rank_request(uuid, text, text, timestamptz) to authenticated;
grant execute on function public.admin_revoke_rank(uuid, text) to authenticated;
grant execute on function public.admin_set_rank_expiry(uuid, timestamptz, text) to authenticated;
grant execute on function public.get_my_rank_request() to authenticated;
