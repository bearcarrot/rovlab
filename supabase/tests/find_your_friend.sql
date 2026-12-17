-- Find Your Friend security and matching integration checks.
-- STATUS: WRITTEN, NOT RUN. Run only on a Supabase DEV BRANCH / dev project after
-- applying 20261217000000_find_your_friend.sql. NEVER run against production.
-- All fixtures and changes are rolled back.

begin;
create schema zz_friend_test;
grant usage on schema zz_friend_test to anon, authenticated;

create function zz_friend_test.ok(cond boolean, msg text) returns void language plpgsql as $f$
begin if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if; end $f$;
create function zz_friend_test.expect_error(sql_text text, expected text, msg text) returns void language plpgsql as $f$
declare got text;
begin
  begin execute sql_text;
  exception when others then
    got := sqlstate;
    if got <> expected then raise exception 'ASSERT FAILED (%): expected %, got %', msg, expected, got; end if;
    return;
  end;
  raise exception 'ASSERT FAILED (%): expected error % but statement succeeded', msg, expected;
end $f$;
create function zz_friend_test.as_anon() returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', '', true); set local role anon; end $f$;
create function zz_friend_test.as_user(uid uuid) returns void language plpgsql as $f$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $f$;
create function zz_friend_test.as_owner() returns void language plpgsql as $f$
begin reset role; perform set_config('request.jwt.claims', '', true); end $f$;
grant execute on all functions in schema zz_friend_test to anon, authenticated;

-- Fixtures: two eligible players and one admin.
insert into auth.users (id,email) values
 ('11111111-1111-4111-8111-111111111111','friend-a@example.test'),
 ('22222222-2222-4222-8222-222222222222','friend-b@example.test'),
 ('33333333-3333-4333-8333-333333333333','friend-admin@example.test');

insert into public.profiles (id,handle,display_name,game_name,contact_links,preferred_lanes,preferred_heroes,rank_code,account_status)
values
 ('11111111-1111-4111-8111-111111111111','friend_a','Friend A','A-UID','[{"app":"line","url":"https://line.me/ti/p/~friend-a"}]'::jsonb,array['slayer'],array[]::uuid[],'commander','active'),
 ('22222222-2222-4222-8222-222222222222','friend_b','Friend B','B-UID','[{"app":"line","url":"https://line.me/ti/p/~friend-b"}]'::jsonb,array['slayer'],array[]::uuid[],'commander','active'),
 ('33333333-3333-4333-8333-333333333333','friend_admin','Friend Admin',null,'[]'::jsonb,'{}','{}',null,'active')
on conflict (id) do update set handle=excluded.handle, display_name=excluded.display_name,
  game_name=excluded.game_name, contact_links=excluded.contact_links,
  preferred_lanes=excluded.preferred_lanes, preferred_heroes=excluded.preferred_heroes,
  rank_code=excluded.rank_code, account_status=excluded.account_status;

insert into public.admin_users(user_id,role)
values ('33333333-3333-4333-8333-333333333333','admin')
on conflict (user_id) do nothing;

insert into public.friend_preferences(user_id,is_discoverable,preferred_ranks,preferred_lanes,play_styles,play_times,voice_preference)
values
 ('11111111-1111-4111-8111-111111111111',true,array['commander'],array['slayer'],array['casual'],array['evening'],'any'),
 ('22222222-2222-4222-8222-222222222222',true,array['commander'],array['slayer'],array['casual'],array['evening'],'any')
on conflict (user_id) do update set is_discoverable=true, preferred_ranks=excluded.preferred_ranks,
  preferred_lanes=excluded.preferred_lanes, play_styles=excluded.play_styles,
  play_times=excluded.play_times, voice_preference=excluded.voice_preference;

-- API roles cannot read internal tables or private schema functions directly.
select zz_friend_test.as_anon();
select zz_friend_test.expect_error('select * from public.friend_swipes','42501','anon cannot read swipe table');
select zz_friend_test.expect_error('select * from public.get_friend_candidates()','42501','anon cannot call candidate RPC');
select zz_friend_test.as_user('11111111-1111-4111-8111-111111111111');
select zz_friend_test.expect_error('select * from public.friend_swipes','42501','authenticated cannot read swipe table directly');
select zz_friend_test.expect_error('select * from public.friend_matches','42501','authenticated cannot read match table directly');
select zz_friend_test.expect_error('select * from public.friend_reports','42501','authenticated cannot read report table directly');

-- Public profile RPCs contain no private game name or contact links.
select zz_friend_test.ok(
  not (to_jsonb(p) ? 'game_name') and not (to_jsonb(p) ? 'contact')
    and not (to_jsonb(p) ? 'contact_links'),
  'public profile v2 does not expose game name or contact fields'
) from public.get_public_profile_v2('22222222-2222-4222-8222-222222222222') p;
select zz_friend_test.ok(
  not (to_jsonb(p) ? 'game_name') and not (to_jsonb(p) ? 'contact')
    and not (to_jsonb(p) ? 'contact_links'),
  'legacy public profile RPC does not expose game name or contact fields'
) from public.get_public_profile('22222222-2222-4222-8222-222222222222');

-- Candidate eligibility and mutual Like.
select zz_friend_test.ok(
  exists (select 1 from public.get_friend_candidates() c where c.user_id='22222222-2222-4222-8222-222222222222'),
  'eligible discoverable player appears in candidate list'
);
select zz_friend_test.ok(
  (select not matched from public.submit_friend_swipe('22222222-2222-4222-8222-222222222222','like')),
  'first Like does not create a match'
);

select zz_friend_test.as_user('22222222-2222-4222-8222-222222222222');
select zz_friend_test.ok(
  (select matched from public.submit_friend_swipe('11111111-1111-4111-8111-111111111111','like')),
  'reciprocal Like creates one mutual match'
);
select zz_friend_test.ok(
  exists (
    select 1 from public.get_friend_matches() m
    where m.user_id='11111111-1111-4111-8111-111111111111'
      and m.game_name='A-UID' and jsonb_array_length(m.contact_links)=1
  ),
  'contact details are returned only from active mutual match RPC'
);

-- Unmatch immediately revokes contact access for both sides and prevents rediscovery.
select zz_friend_test.as_user('11111111-1111-4111-8111-111111111111');
select public.unmatch_friend((select id from public.friend_matches
  where user_low='11111111-1111-4111-8111-111111111111' and user_high='22222222-2222-4222-8222-222222222222'));
select zz_friend_test.ok((select count(*)=0 from public.get_friend_matches()),'unmatch revokes contact access');
select zz_friend_test.as_user('22222222-2222-4222-8222-222222222222');
select zz_friend_test.ok((select count(*)=0 from public.get_friend_matches()),'other match member also loses contact access after unmatch');
select zz_friend_test.as_user('11111111-1111-4111-8111-111111111111');
select zz_friend_test.ok(not exists (select 1 from public.get_friend_candidates() c where c.user_id='22222222-2222-4222-8222-222222222222'),'unmatched pair is not rediscovered');

-- Block and report.
select public.block_friend('22222222-2222-4222-8222-222222222222');
select zz_friend_test.ok(not exists (select 1 from public.get_friend_candidates() c where c.user_id='22222222-2222-4222-8222-222222222222'),'blocked player is not discoverable');
select public.report_friend('22222222-2222-4222-8222-222222222222','other','test report');
select zz_friend_test.expect_error('select * from public.admin_list_friend_reports(\'new\')','P0001','non-admin cannot read player reports');

select zz_friend_test.as_user('33333333-3333-4333-8333-333333333333');
select zz_friend_test.ok(
  exists (select 1 from public.admin_list_friend_reports('new') r where r.reported_user_id='22222222-2222-4222-8222-222222222222'),
  'admin can view player reports'
);
select public.admin_update_friend_report(
  (select id from public.friend_reports where reporter_id='11111111-1111-4111-8111-111111111111' and reported_user_id='22222222-2222-4222-8222-222222222222'),
  'reviewed'
);
select zz_friend_test.ok(
  exists (select 1 from public.friend_reports where reporter_id='11111111-1111-4111-8111-111111111111' and status='reviewed'),
  'admin can update player report status'
);

select zz_friend_test.as_owner();
drop schema zz_friend_test cascade;
rollback;

do $$ begin raise notice 'Find Your Friend checks passed.'; end $$;
