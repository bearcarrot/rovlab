-- Extra assertions after 20261128130000_supporter_badge.sql (run.sh POST=...). Any failed expectation raises and stops psql.
\set ON_ERROR_STOP 1
\set A '00000000-0000-0000-0000-00000000000a'
\set B '00000000-0000-0000-0000-00000000000b'
\set C '00000000-0000-0000-0000-00000000000c'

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

-- 1. Non-admin cannot grant.
set role authenticated;
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect_error(format('select public.admin_set_supporter(%L, true, %L)', :'A', 'x'), 'FORBIDDEN');

-- 2-4. Admin: grant twice (idempotent), revoke a non-supporter (no-op), unknown user.
select set_config('request.jwt.claim.sub', :'C', false);
select public.admin_set_supporter(:'A', true, '  Ko-fi 28 Nov  ');
select public.admin_set_supporter(:'A', true, 'again');
select public.admin_set_supporter(:'B', false, null);
select pg_temp.expect_error(format('select public.admin_set_supporter(%L, true, null)', gen_random_uuid()), 'NOT_FOUND');
select pg_temp.expect_error(format('select public.admin_set_supporter(%L, null, null)', :'A'), 'NOT_FOUND');
reset role;
do $$ begin
  assert (select count(*) from public.supporters) = 1, 'exactly one supporter row';
  assert (select granted_by from public.supporters) = '00000000-0000-0000-0000-00000000000c', 'granted_by is the admin';
  assert (select count(*) from public.admin_audit_log where action = 'grant_supporter') = 1, 'one grant audit row';
  assert (select meta ->> 'reason' from public.admin_audit_log where action = 'grant_supporter') = 'Ko-fi 28 Nov', 'note trimmed, stored as reason';
  assert (select count(*) from public.admin_audit_log where action = 'revoke_supporter') = 0, 'no-op revoke not logged';
end $$;

-- 5. Flags: true exactly on A's rows, as anon and as B.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare a uuid := '00000000-0000-0000-0000-00000000000a'; begin
  assert (select bool_and(is_supporter = (user_id = a)) and count(*) > 0 from public.list_comments('aleister')), 'list_comments';
  assert (select bool_and(is_supporter = (owner_id = a)) and count(*) > 0 from public.list_community_drafts()), 'drafts';
  assert (select bool_and(is_supporter = (owner_id = a)) and count(*) > 0 from public.list_community_tier_lists()), 'tier lists';
  assert (select bool_and(author_is_supporter = (author_id = a)) and count(*) = 2 from public.get_user_combo_meta(
    array['00000000-0000-0000-0006-000000000001','00000000-0000-0000-0006-000000000002']::uuid[])), 'combo meta';
  assert (select bool_and(is_supporter = (id = a)) and count(*) = 2 from public.get_public_authors(
    array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000d']::uuid[])), 'authors';
  assert (select is_supporter from public.get_public_profile_v2(a)), 'profile A';
  assert not (select is_supporter from public.get_public_profile_v2('00000000-0000-0000-0000-00000000000d')), 'profile D';
end $$;
select pg_temp.expect_error('select public.get_my_supporter_status()', 'PERMISSION');
select pg_temp.expect_error('select * from public.supporters', 'PERMISSION');

set role authenticated;
select set_config('request.jwt.claim.sub', :'B', false);
do $$ declare a uuid := '00000000-0000-0000-0000-00000000000a'; begin
  assert (select bool_and(is_supporter = (user_id = a)) and count(*) > 0 from public.following_feed()), 'feed';
  assert (select bool_and(actor_is_supporter = (actor_id = a)) and count(*) > 0 from public.list_notifications()), 'notifications';
  assert not public.get_my_supporter_status(), 'B is not a supporter';
end $$;
select pg_temp.expect_error('select * from public.supporters', 'PERMISSION');
select set_config('request.jwt.claim.sub', :'A', false);
do $$ begin assert public.get_my_supporter_status(), 'A sees own status'; end $$;
select set_config('request.jwt.claim.sub', :'C', false);
do $$ begin
  assert (public.admin_user_detail('00000000-0000-0000-0000-00000000000a') ->> 'is_supporter')::boolean, 'admin detail A';
  assert not (public.admin_user_detail('00000000-0000-0000-0000-00000000000b') ->> 'is_supporter')::boolean, 'admin detail B';
  -- admin Users page
  assert (public.admin_user_stats() ->> 'supporters')::int = 1, 'stats: one supporter';
  assert (select array_agg(id) from public.admin_list_users(null, 'supporter')) = array['00000000-0000-0000-0000-00000000000a'::uuid], 'filter: A only';
  assert (select total_count from public.admin_list_users(null, 'supporter')) = 1, 'filter: total_count';
  assert (select count(*) from public.admin_list_users(null, 'supporter', 20, 0, null, 'yes')) = 1, 'filter + Verified (A is verified)';
  assert (select count(*) from public.admin_list_users(null, 'supporter', 20, 0, null, 'no')) = 0, 'filter + not Verified';
  assert (select count(*) from public.admin_list_users('bra', 'supporter')) = 0, 'filter + search for B';
end $$;
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect_error($q$select * from public.admin_list_users(null, 'supporter')$q$, 'FORBIDDEN');
select pg_temp.expect_error('select public.admin_user_stats()', 'FORBIDDEN');
select set_config('request.jwt.claim.sub', :'C', false);

-- 6. Revoke, then cascade on account deletion.
select public.admin_set_supporter(:'A', false, 'test revoke');
select public.admin_set_supporter(:'A', true, null);
reset role;
do $$ begin
  assert (select count(*) from public.admin_audit_log where action = 'revoke_supporter') = 1, 'real revoke logged';
  delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
  assert (select count(*) from public.supporters) = 0, 'cascade on user delete';
  assert (public.admin_user_stats() ->> 'supporters')::int = 0, 'stats follow the cascade';
  assert (select count(*) from public.admin_list_users(null, 'supporter')) = 0, 'filter empty after the cascade';
end $$;
