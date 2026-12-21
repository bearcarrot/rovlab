-- Find Your Friend production-safe transactional integration checks.
-- Run ONLY after applying both 20261217000000_find_your_friend.sql and
-- 20261218024142_friend_discovery_default_opt_out.sql. The second migration
-- creates the trigger/default that makes newly eligible profiles discoverable.
-- Execute this entire file as one SQL batch using the Supabase SQL Editor / postgres role.
-- Every fixture (including auth.users, trigger-created profiles, admin_users, and helper schema)
-- is created inside this transaction and is explicitly rolled back at the end.
-- If any assertion fails, PostgreSQL aborts the transaction; issue ROLLBACK before retrying.
-- No existing user/profile/admin row is selected, updated, or deleted.

begin;

create schema zz_friend_test;
grant usage on schema zz_friend_test to anon, authenticated;

create table zz_friend_test.fixture_ids (
  a_id uuid primary key default gen_random_uuid(),
  b_id uuid not null default gen_random_uuid(),
  c_id uuid not null default gen_random_uuid(),
  d_id uuid not null default gen_random_uuid(),
  admin_id uuid not null default gen_random_uuid(),
  email_suffix text not null default gen_random_uuid()::text
);
insert into zz_friend_test.fixture_ids default values;

create function zz_friend_test.id_a() returns uuid
language sql security definer set search_path = ''
as $$ select a_id from zz_friend_test.fixture_ids limit 1 $$;
create function zz_friend_test.id_b() returns uuid
language sql security definer set search_path = ''
as $$ select b_id from zz_friend_test.fixture_ids limit 1 $$;
create function zz_friend_test.id_c() returns uuid
language sql security definer set search_path = ''
as $$ select c_id from zz_friend_test.fixture_ids limit 1 $$;
create function zz_friend_test.id_d() returns uuid
language sql security definer set search_path = ''
as $$ select d_id from zz_friend_test.fixture_ids limit 1 $$;
create function zz_friend_test.id_admin() returns uuid
language sql security definer set search_path = ''
as $$ select admin_id from zz_friend_test.fixture_ids limit 1 $$;

create function zz_friend_test.ok(cond boolean, msg text)
returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if;
end $$;

create function zz_friend_test.expect_error(sql_text text, expected_state text, msg text)
returns void language plpgsql as $$
declare got text;
begin
  begin
    execute sql_text;
  exception when others then
    got := sqlstate;
    if got <> expected_state then
      raise exception 'ASSERT FAILED (%): expected SQLSTATE %, got %', msg, expected_state, got;
    end if;
    return;
  end;
  raise exception 'ASSERT FAILED (%): expected SQLSTATE % but statement succeeded', msg, expected_state;
end $$;

create function zz_friend_test.as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
end $$;

create function zz_friend_test.as_user(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

grant execute on all functions in schema zz_friend_test to anon, authenticated;

-- New UUIDs and unique emails guarantee that this never collides with real accounts.
-- on_auth_user_created creates the matching profile rows within this same transaction.
insert into auth.users (id, email)
values
  (zz_friend_test.id_a(), 'friend-a-' || (select email_suffix from zz_friend_test.fixture_ids) || '@example.invalid'),
  (zz_friend_test.id_b(), 'friend-b-' || (select email_suffix from zz_friend_test.fixture_ids) || '@example.invalid'),
  (zz_friend_test.id_c(), 'friend-c-' || (select email_suffix from zz_friend_test.fixture_ids) || '@example.invalid'),
  (zz_friend_test.id_d(), 'friend-d-' || (select email_suffix from zz_friend_test.fixture_ids) || '@example.invalid'),
  (zz_friend_test.id_admin(), 'friend-admin-' || (select email_suffix from zz_friend_test.fixture_ids) || '@example.invalid');

update public.profiles
set display_name = case id
      when zz_friend_test.id_a() then 'Friend Test A'
      when zz_friend_test.id_b() then 'Friend Test B'
      when zz_friend_test.id_c() then 'Friend Test C'
      when zz_friend_test.id_d() then 'Friend Test D'
      else 'Friend Test Admin'
    end,
    game_name = case id
      when zz_friend_test.id_a() then 'A-UID'
      when zz_friend_test.id_b() then 'B-UID'
      when zz_friend_test.id_c() then 'C-UID'
      when zz_friend_test.id_d() then 'D-UID'
      else null
    end,
    contact_links = case id
      when zz_friend_test.id_a() then '[{"app":"line","url":"https://line.me/ti/p/~friend-test-a"}]'::jsonb
      when zz_friend_test.id_b() then '[{"app":"line","url":"https://line.me/ti/p/~friend-test-b"}]'::jsonb
      else '[]'::jsonb
    end,
    preferred_lanes = array['slayer']::text[],
    preferred_heroes = array[]::uuid[],
    rank_code = 'commander'
where id in (
  zz_friend_test.id_a(), zz_friend_test.id_b(), zz_friend_test.id_c(),
  zz_friend_test.id_d(), zz_friend_test.id_admin()
);

select zz_friend_test.ok(
  (select count(*) = 5
   from public.friend_preferences
   where user_id in (
     zz_friend_test.id_a(), zz_friend_test.id_b(), zz_friend_test.id_c(),
     zz_friend_test.id_d(), zz_friend_test.id_admin()
   ) and is_discoverable),
  'newly eligible profiles are discoverable by default'
);

select zz_friend_test.ok(
  (select column_default like '%true%'
   from information_schema.columns
   where table_schema = 'public'
     and table_name = 'friend_preferences'
     and column_name = 'is_discoverable'),
  'new friend preferences default to discoverable'
);

-- Explicit opt-outs must survive later profile edits; profile triggers must not silently re-enable discovery.
update public.friend_preferences
set is_discoverable = false
where user_id = zz_friend_test.id_d();
update public.profiles
set bio = 'friend test profile edit after opt-out'
where id = zz_friend_test.id_d();
select zz_friend_test.ok(
  (select not is_discoverable
   from public.friend_preferences
   where user_id = zz_friend_test.id_d()),
  'explicit discovery opt-out survives later profile edits'
);


insert into public.admin_users(user_id, role)
values (zz_friend_test.id_admin(), 'admin');

insert into public.friend_preferences(
  user_id, is_discoverable, preferred_ranks, preferred_lanes,
  play_styles, play_times, voice_preference
)
select uid, true, array['commander'], array['slayer'],
       array['casual'], array['evening'], 'any'
from unnest(array[
  zz_friend_test.id_a(), zz_friend_test.id_b(),
  zz_friend_test.id_c(), zz_friend_test.id_d()
]::uuid[]) as uid
on conflict (user_id) do update set
  is_discoverable = excluded.is_discoverable,
  preferred_ranks = excluded.preferred_ranks,
  preferred_lanes = excluded.preferred_lanes,
  play_styles = excluded.play_styles,
  play_times = excluded.play_times,
  voice_preference = excluded.voice_preference;

-- Anonymous access: public profile fields remain public, private game/contact fields do not.
select zz_friend_test.as_anon();
select zz_friend_test.ok(
  not has_schema_privilege('anon', 'private', 'USAGE'),
  'anon cannot access the private implementation schema'
);
select zz_friend_test.ok(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in ('get_friend_preferences', 'get_friend_candidates', 'submit_friend_swipe')
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  'anon has no execute privilege on private friend functions'
);
select zz_friend_test.expect_error(
  'select * from public.friend_preferences',
  '42501',
  'anon cannot read friend preferences'
);
select zz_friend_test.expect_error(
  'select * from public.friend_swipes',
  '42501',
  'anon cannot read friend swipes'
);
select zz_friend_test.expect_error(
  'select * from public.get_friend_candidates()',
  '42501',
  'anon cannot call friend discovery RPC'
);
select zz_friend_test.ok(
  exists (
    select 1 from public.get_public_profile_v2(zz_friend_test.id_b()) p
    where not (to_jsonb(p) ? 'game_name')
      and not (to_jsonb(p) ? 'contact')
      and not (to_jsonb(p) ? 'contact_links')
  ),
  'public profile v2 does not expose game identity or contact fields'
);
select zz_friend_test.ok(
  exists (
    select 1 from public.get_public_profile(zz_friend_test.id_b()) p
    where not (to_jsonb(p) ? 'game_name')
      and not (to_jsonb(p) ? 'contact')
      and not (to_jsonb(p) ? 'contact_links')
  ),
  'legacy public profile RPC does not expose game identity or contact fields'
);

-- Authenticated users can use RPCs but cannot read internal tables directly.
select zz_friend_test.as_user(zz_friend_test.id_a());
select zz_friend_test.expect_error('select * from public.friend_preferences','42501','authenticated cannot read preferences directly');
select zz_friend_test.expect_error('select * from public.friend_swipes','42501','authenticated cannot read swipes directly');
select zz_friend_test.expect_error('select * from public.friend_matches','42501','authenticated cannot read matches directly');
select zz_friend_test.expect_error('select * from public.friend_blocks','42501','authenticated cannot read blocks directly');
select zz_friend_test.expect_error('select * from public.friend_reports','42501','authenticated cannot read reports directly');
select zz_friend_test.ok(
  exists (select 1 from public.get_friend_preferences() p where p.user_id = zz_friend_test.id_a()),
  'user can read only their own preferences through RPC'
);
select zz_friend_test.ok(
  exists (select 1 from public.get_friend_candidates() c where c.user_id = zz_friend_test.id_b()),
  'eligible discoverable player appears in candidate list'
);

-- Mutual Like creates one match; contacts are visible only while that match is active.
select zz_friend_test.ok(
  (select not matched from public.submit_friend_swipe(zz_friend_test.id_b(), 'like')),
  'first Like does not create a match'
);
select zz_friend_test.as_user(zz_friend_test.id_b());
select zz_friend_test.ok(
  (select matched from public.submit_friend_swipe(zz_friend_test.id_a(), 'like')),
  'reciprocal Like creates a mutual match'
);
select zz_friend_test.ok(
  exists (
    select 1 from public.get_friend_matches() m
    where m.user_id = zz_friend_test.id_a()
      and m.game_name = 'A-UID'
      and jsonb_array_length(m.contact_links) = 1
  ),
  'active mutual match returns contact details'
);

select zz_friend_test.as_user(zz_friend_test.id_a());
select public.unmatch_friend((
  select match_id from public.get_friend_matches()
  where user_id = zz_friend_test.id_b()
  limit 1
));
select zz_friend_test.ok(
  (select count(*) = 0 from public.get_friend_matches()),
  'unmatch revokes contact access for the first member'
);
select zz_friend_test.ok(
  not exists (select 1 from public.get_friend_candidates() c where c.user_id = zz_friend_test.id_b()),
  'unmatched pair cannot be rediscovered'
);
select zz_friend_test.as_user(zz_friend_test.id_b());
select zz_friend_test.ok(
  (select count(*) = 0 from public.get_friend_matches()),
  'unmatch revokes contact access for the second member'
);

-- Blocking an active match also revokes both sides' contact access immediately.
select zz_friend_test.as_user(zz_friend_test.id_c());
select zz_friend_test.ok(
  (select not matched from public.submit_friend_swipe(zz_friend_test.id_d(), 'like')),
  'first Like in block scenario does not create a match'
);
select zz_friend_test.as_user(zz_friend_test.id_d());
select zz_friend_test.ok(
  (select matched from public.submit_friend_swipe(zz_friend_test.id_c(), 'like')),
  'second pair creates an active match before block'
);
select zz_friend_test.as_user(zz_friend_test.id_c());
select public.block_friend(zz_friend_test.id_d());
select zz_friend_test.ok(
  (select count(*) = 0 from public.get_friend_matches()),
  'blocking revokes the blocker contact access'
);
select zz_friend_test.ok(
  not exists (select 1 from public.get_friend_candidates() c where c.user_id = zz_friend_test.id_d()),
  'blocked player is removed from discovery'
);
select zz_friend_test.as_user(zz_friend_test.id_d());
select zz_friend_test.ok(
  (select count(*) = 0 from public.get_friend_matches()),
  'blocking revokes the other member contact access'
);

-- Reports are private to moderators and report status changes go through guarded RPCs.
select zz_friend_test.as_user(zz_friend_test.id_a());
select public.report_friend(zz_friend_test.id_b(), 'other', 'transactional production-safe test');
select zz_friend_test.expect_error(
  'select * from public.admin_list_friend_reports(''new'')',
  'P0001',
  'non-admin cannot list player reports'
);
select zz_friend_test.as_user(zz_friend_test.id_admin());
select zz_friend_test.ok(
  exists (
    select 1 from public.admin_list_friend_reports('new') r
    where r.reported_user_id = zz_friend_test.id_b()
  ),
  'admin can view player reports through guarded RPC'
);
select public.admin_update_friend_report(
  (select id from public.admin_list_friend_reports('new')
   where reported_user_id = zz_friend_test.id_b()
     and reporter_id = zz_friend_test.id_a()
   limit 1),
  'reviewed'
);
select zz_friend_test.ok(
  exists (
    select 1 from public.admin_list_friend_reports('reviewed') r
    where r.reported_user_id = zz_friend_test.id_b()
  ),
  'admin can update report status through guarded RPC'
);

reset role;
do $$ begin raise notice 'Find Your Friend production-safe checks passed; rolling back all fixtures.'; end $$;
rollback;
