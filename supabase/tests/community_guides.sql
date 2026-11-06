-- Community Guides RLS integration checks.
-- STATUS: WRITTEN, NEVER RUN. Run only on a Supabase DEV BRANCH / dev project AFTER applying
-- supabase/migrations/20261107_community_guides.sql. NEVER run on production.
-- Everything is rolled back. Success = final NOTICE and no ASSERT error.

begin;

create schema zz_guide_test;
grant usage on schema zz_guide_test to anon, authenticated;

create function zz_guide_test.ok(cond boolean, msg text) returns void language plpgsql as $f$
begin
  if cond is not true then raise exception 'ASSERT FAILED: %', msg; end if;
end $f$;

create function zz_guide_test.expect_error(sql_text text, expected text, msg text) returns void language plpgsql as $f$
declare d text; good boolean;
begin
  begin
    execute sql_text;
  exception when others then
    get stacked diagnostics d = pg_exception_detail;
    if expected = '42501' then good := (sqlstate = '42501'); else good := (d = expected); end if;
    if not good then raise exception 'ASSERT FAILED (%): wrong error: sqlstate=% detail=%', msg, sqlstate, d; end if;
    return;
  end;
  raise exception 'ASSERT FAILED (%): expected % but the statement succeeded', msg, expected;
end $f$;

create function zz_guide_test.as_anon() returns void language plpgsql as $f$
begin perform set_config('request.jwt.claims', '', true); set local role anon; end $f$;
create function zz_guide_test.as_user(uid uuid) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $f$;
create function zz_guide_test.as_owner() returns void language plpgsql as $f$
begin reset role; perform set_config('request.jwt.claims', '', true); end $f$;
grant execute on all functions in schema zz_guide_test to anon, authenticated;

-- ---------- FIXTURES ----------
insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'guide-owner@example.test'),
  ('22222222-2222-4222-8222-222222222222', 'guide-other@example.test'),
  ('33333333-3333-4333-8333-333333333333', 'guide-suspended@example.test'),
  ('44444444-4444-4444-8444-444444444444', 'guide-admin@example.test');

insert into public.profiles (id, handle, account_status) values
  ('11111111-1111-4111-8111-111111111111', 'cg-owner', 'active'),
  ('22222222-2222-4222-8222-222222222222', 'cg-other', 'active'),
  ('33333333-3333-4333-8333-333333333333', 'cg-suspended', 'suspended'),
  ('44444444-4444-4444-8444-444444444444', 'cg-admin', 'active')
on conflict (id) do update set handle = excluded.handle, account_status = excluded.account_status;

insert into public.admin_users (user_id, role)
values ('44444444-4444-4444-8444-444444444444', 'admin');

-- Existing Official + Community rows in every state.
insert into public.guides (slug, title, content, status, author_id, excerpt) values
  ('cg-official', 'Official guide', 'official content', 'published', null, 'official'),
  ('cg-owner-published', 'Owner published', 'public content', 'published', '11111111-1111-4111-8111-111111111111', 'public'),
  ('cg-owner-draft', 'Owner draft', 'private draft', 'draft', '11111111-1111-4111-8111-111111111111', 'draft'),
  ('cg-owner-hidden', 'Owner hidden', 'hidden content', 'hidden', '11111111-1111-4111-8111-111111111111', 'hidden'),
  ('cg-other-published', 'Other published', 'public content', 'published', '22222222-2222-4222-8222-222222222222', 'public'),
  ('cg-other-draft', 'Other draft', 'private draft', 'draft', '22222222-2222-4222-8222-222222222222', 'draft');

-- ---------- ANON ----------
select zz_guide_test.as_anon();
select zz_guide_test.ok(
  (select array_agg(slug order by slug) from public.guides) =
  array['cg-official', 'cg-other-published', 'cg-owner-published'],
  'anon sees Official and published Community guides only'
);
select zz_guide_test.expect_error(
  $q$insert into public.guides (slug, title, content) values ('cg-anon', 'Anon', 'x')$q$,
  '42501',
  'anon cannot create guides'
);

-- ---------- OWNER ----------
select zz_guide_test.as_user('11111111-1111-4111-8111-111111111111');
select zz_guide_test.ok(
  (select count(*) from public.guides where author_id = auth.uid()) = 3,
  'owner sees own published, draft, and hidden guides'
);
select zz_guide_test.expect_error(
  $q$insert into public.guides (slug, title, content, author_id, status) values ('cg-spoof', 'Spoof', 'x', '22222222-2222-4222-8222-222222222222', 'published')$q$,
  '42501',
  'owner cannot create a guide for another user'
);
select zz_guide_test.expect_error(
  $q$insert into public.guides (slug, title, content, author_id, status) values ('cg-self-hide', 'Hidden', 'x', '11111111-1111-4111-8111-111111111111', 'hidden')$q$,
  '42501',
  'owner cannot create Hidden content'
);
insert into public.guides (slug, title, content, author_id, status, excerpt)
values ('cg-owner-new-draft', 'New draft', 'draft body', auth.uid(), 'draft', 'draft');
insert into public.guides (slug, title, content, author_id, status, excerpt, published_at)
values ('cg-owner-new-published', 'New published', 'published body', auth.uid(), 'published', 'published', now());
select zz_guide_test.expect_error(
  $q$update public.guides set status = 'hidden' where slug = 'cg-owner-published'$q$,
  '42501',
  'owner cannot hide or self-moderate a guide'
);
select zz_guide_test.expect_error(
  $q$update public.guides set status = 'published' where slug = 'cg-owner-hidden'$q$,
  '42501',
  'owner cannot restore a Hidden guide'
);
select zz_guide_test.expect_error(
  $q$update public.guides set author_id = '22222222-2222-4222-8222-222222222222' where slug = 'cg-owner-published'$q$,
  '42501',
  'owner cannot transfer guide ownership'
);
delete from public.guides where slug = 'cg-owner-hidden';
select zz_guide_test.ok(not exists (select 1 from public.guides where slug = 'cg-owner-hidden'), 'owner may delete own Hidden guide');

-- ---------- SUSPENDED USER ----------
select zz_guide_test.as_user('33333333-3333-4333-8333-333333333333');
select zz_guide_test.expect_error(
  $q$insert into public.guides (slug, title, content, author_id, status) values ('cg-suspended', 'Suspended', 'x', '33333333-3333-4333-8333-333333333333', 'published')$q$,
  '42501',
  'suspended account cannot publish'
);

-- ---------- ADMIN ----------
select zz_guide_test.as_user('44444444-4444-4444-8444-444444444444');
select zz_guide_test.ok((select count(*) from public.guides) >= 6, 'admin can see all guide states');
update public.guides set status = 'published' where slug = 'cg-owner-draft';
select zz_guide_test.ok((select status = 'published' from public.guides where slug = 'cg-owner-draft'), 'admin can publish a Draft');
update public.guides set status = 'hidden' where slug = 'cg-owner-published';
select zz_guide_test.ok((select status = 'hidden' from public.guides where slug = 'cg-owner-published'), 'admin can hide a published guide');

select zz_guide_test.as_owner();
drop schema zz_guide_test cascade;
rollback;

do $$
begin
  raise notice 'Community Guides RLS checks passed.';
end $$;
