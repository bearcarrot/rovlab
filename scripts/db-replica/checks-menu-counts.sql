-- Assertions for 20261129100000_admin_menu_counts.sql (run.sh POST=...). Any failed expectation raises and stops psql.
-- Fixtures: the live count RPCs the admin pages use today (production 2026-11-29), so the new function is checked
-- against the numbers the pages show, not against a re-statement of its own SQL.
\set ON_ERROR_STOP 1
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'

CREATE OR REPLACE FUNCTION public.admin_contact_counts()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'new',   count(*) filter (where status = 'new'),
      'total', count(*)
    )
    from public.contact_messages
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_coach_feedback_counts()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'likes',       count(*) filter (where rating = 'like'),
      'dislikes',    count(*) filter (where rating = 'dislike'),
      'new_reports', count(*) filter (where rating = 'dislike' and status = 'new')
    )
    from public.coach_feedback
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_rank_requests(p_status text DEFAULT 'pending'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, user_id uuid, display_name text, handle text, openid text, requested_rank text, status text, ai_result jsonb, ai_model text, evidence_key text, decision_reason text, created_at timestamp with time zone, reviewed_at timestamp with time zone, expires_at timestamp with time zone, total_count bigint)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.admin_list_community_content_reports(p_status text DEFAULT 'new'::text, p_limit integer DEFAULT 100)
 RETURNS TABLE(id uuid, status text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
-- trimmed fixture: same row filter and cap as production (titles/owners/reporter names omitted)
begin if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 return query select r.id, r.status from public.community_content_reports r
 where p_status='all' or r.status=p_status order by r.created_at desc limit least(greatest(coalesce(p_limit,100),1),100); end $function$;

-- Data: a mix of counted and not-counted rows for each badge.
insert into public.contact_messages (id, status, created_at) values
  (gen_random_uuid(), 'new', now()), (gen_random_uuid(), 'new', now()), (gen_random_uuid(), 'new', now()),
  (gen_random_uuid(), 'read', now()), (gen_random_uuid(), 'resolved', now());
insert into public.rank_verification_requests (id, user_id, status, created_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000a', 'pending', now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000b', 'pending', now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-00000000000d', 'approved', now()),
  (gen_random_uuid(), gen_random_uuid(), 'pending', now()); -- no profile: the admin list hides it, so the badge must too
insert into public.coach_feedback (id, rating, status, created_at) values
  (gen_random_uuid(), 'dislike', 'new', now()), (gen_random_uuid(), 'dislike', 'new', now()),
  (gen_random_uuid(), 'dislike', 'reviewed', now()), (gen_random_uuid(), 'like', 'new', now());
insert into public.community_content_reports (id, content_kind, content_id, reporter_id, reason, status, created_at) values
  (gen_random_uuid(), 'draft', gen_random_uuid(), :'B', 'spam', 'new', now()),
  (gen_random_uuid(), 'combo', gen_random_uuid(), :'B', 'abuse', 'new', now()),
  (gen_random_uuid(), 'build', gen_random_uuid(), :'B', 'other', 'dismissed', now());

create function pg_temp.expect_error(p_sql text, p_detail text) returns void language plpgsql as $$
declare v_detail text; v_state text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail, v_state = returned_sqlstate;
    if p_detail = 'PERMISSION' and v_state = '42501' then return; end if;
    if v_detail = p_detail then return; end if;
    raise exception 'expected % from [%], got % / %', p_detail, p_sql, v_state, v_detail;
  end;
  raise exception 'expected % from [%], but it succeeded', p_detail, p_sql;
end $$;
grant execute on function pg_temp.expect_error(text, text) to anon, authenticated;

-- Admin: exact numbers, and equal to what each admin page's own RPC reports.
set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false);
do $$ declare m jsonb := public.admin_menu_counts(); begin
  assert (select array_agg(k order by k) from jsonb_object_keys(m) k) = array['coach','community_reports','contact','verified_rank'], 'four keys: ' || m::text;
  assert (m ->> 'contact')::int = 3, 'contact ' || m::text;
  assert (m ->> 'verified_rank')::int = 2, 'verified_rank (profile-less request excluded) ' || m::text;
  assert (m ->> 'coach')::int = 2, 'coach ' || m::text;
  assert (m ->> 'community_reports')::int = 2, 'community_reports ' || m::text;
  assert (m ->> 'contact')::int = (public.admin_contact_counts() ->> 'new')::int, 'matches admin_contact_counts';
  assert (m ->> 'verified_rank')::int = (select total_count from public.admin_list_rank_requests('pending', 1, 0)), 'matches admin_list_rank_requests';
  assert (m ->> 'coach')::int = (public.admin_coach_feedback_counts() ->> 'new_reports')::int, 'matches admin_coach_feedback_counts';
  assert (m ->> 'community_reports')::int = (select count(*) from public.admin_list_community_content_reports('new', 100)), 'matches the reports list';
end $$;

-- Non-admin: FORBIDDEN. Anonymous: no execute grant at all.
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect_error('select public.admin_menu_counts()', 'FORBIDDEN');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.expect_error('select public.admin_menu_counts()', 'PERMISSION');
reset role;

do $$ begin
  assert (select proacl::text from pg_proc where proname = 'admin_menu_counts')
    = '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}', 'grants';
  assert (select provolatile from pg_proc where proname = 'admin_menu_counts') = 's', 'stable (read-only)';
  assert (select prosecdef from pg_proc where proname = 'admin_menu_counts'), 'security definer';
end $$;
