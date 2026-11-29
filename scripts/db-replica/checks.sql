-- Calls every author RPC as each role and prints "label<TAB>json" lines (psql -At). Errors are captured as JSON, not raised,
-- so a lost grant shows up as a difference instead of aborting the run.
create function pg_temp.chk(p_label text, p_role text, p_sub text, p_sql text) returns text
language plpgsql as $$
declare r json;
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub, ''), true);
  execute format('set local role %I', p_role);
  begin
    execute format('select coalesce(json_agg(t order by t::text), ''[]''::json) from (%s) t', p_sql) into r;
  exception when others then
    r := json_build_object('error', sqlerrm, 'sqlstate', sqlstate);
  end;
  reset role;
  return p_label || E'\t' || r::jsonb::text; -- jsonb text is single-line
end $$;

\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set C '''00000000-0000-0000-0000-00000000000c'''
\set D '''00000000-0000-0000-0000-00000000000d'''

select pg_temp.chk('list_comments:anon', 'anon', null, $q$select * from public.list_comments('aleister')$q$);
select pg_temp.chk('list_comments:B', 'authenticated', :B, $q$select * from public.list_comments('aleister')$q$);
select pg_temp.chk('list_comments:D-own-hidden', 'authenticated', :D, $q$select * from public.list_comments('aleister', null, 'new')$q$);
select pg_temp.chk('list_comments:replies', 'anon', null, $q$select * from public.list_comments('aleister', '00000000-0000-0000-0001-000000000001')$q$);
select pg_temp.chk('list_community_drafts:anon', 'anon', null, $q$select * from public.list_community_drafts()$q$);
select pg_temp.chk('list_community_drafts:B-blocks-D', 'authenticated', :B, $q$select * from public.list_community_drafts('liked')$q$);
select pg_temp.chk('list_community_drafts:C-admin', 'authenticated', :C, $q$select * from public.list_community_drafts('popular')$q$);
select pg_temp.chk('list_community_drafts:only', 'anon', null, $q$select * from public.list_community_drafts('new', null, 20, 0, '00000000-0000-0000-0004-000000000001')$q$);
select pg_temp.chk('list_community_drafts:search', 'anon', null, $q$select * from public.list_community_drafts('new', 'alp')$q$);
select pg_temp.chk('list_community_tier_lists:anon', 'anon', null, $q$select * from public.list_community_tier_lists()$q$);
select pg_temp.chk('list_community_tier_lists:B', 'authenticated', :B, $q$select * from public.list_community_tier_lists('liked')$q$);
select pg_temp.chk('list_community_tier_lists:only', 'anon', null, $q$select * from public.list_community_tier_lists('new', null, 20, 0, '00000000-0000-0000-0005-000000000001')$q$);
select pg_temp.chk('get_user_combo_meta:anon', 'anon', null, $q$select * from public.get_user_combo_meta(array['00000000-0000-0000-0006-000000000001','00000000-0000-0000-0006-000000000002','00000000-0000-0000-0006-000000000003']::uuid[])$q$);
select pg_temp.chk('get_user_combo_meta:B-owner', 'authenticated', :B, $q$select * from public.get_user_combo_meta(array['00000000-0000-0000-0006-000000000001','00000000-0000-0000-0006-000000000003']::uuid[])$q$);
select pg_temp.chk('get_public_authors:anon', 'anon', null, $q$select * from public.get_public_authors(array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000d']::uuid[])$q$);
select pg_temp.chk('get_public_authors:B-self', 'authenticated', :B, $q$select * from public.get_public_authors(array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b']::uuid[])$q$);
select pg_temp.chk('get_public_authors:C-admin', 'authenticated', :C, $q$select * from public.get_public_authors(array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000d']::uuid[])$q$);
select pg_temp.chk('get_public_profile_v2:anon', 'anon', null, $q$select * from public.get_public_profile_v2('00000000-0000-0000-0000-00000000000a')$q$);
select pg_temp.chk('get_public_profile_v2:B', 'authenticated', :B, $q$select * from public.get_public_profile_v2('00000000-0000-0000-0000-00000000000d')$q$);
select pg_temp.chk('following_feed:B', 'authenticated', :B, $q$select * from public.following_feed()$q$);
select pg_temp.chk('following_feed:anon', 'anon', null, $q$select * from public.following_feed()$q$);
select pg_temp.chk('list_notifications:B', 'authenticated', :B, $q$select * from public.list_notifications()$q$);
select pg_temp.chk('list_notifications:anon', 'anon', null, $q$select * from public.list_notifications()$q$);
select pg_temp.chk('admin_user_detail:C', 'authenticated', :C, $q$select public.admin_user_detail('00000000-0000-0000-0000-00000000000a') as d$q$);
select pg_temp.chk('admin_user_detail:B-forbidden', 'authenticated', :B, $q$select public.admin_user_detail('00000000-0000-0000-0000-00000000000a') as d$q$);
-- Admin Users page (stats strip + list). The 'supporter' filter is asserted in checks-supporter.sql: before the migration
-- that value fell through to "everyone", so it cannot be compared here.
select pg_temp.chk('admin_user_stats:C', 'authenticated', :C, $q$select public.admin_user_stats() as d$q$);
select pg_temp.chk('admin_user_stats:B-forbidden', 'authenticated', :B, $q$select public.admin_user_stats() as d$q$);
select pg_temp.chk('admin_list_users:C-all', 'authenticated', :C, $q$select * from public.admin_list_users()$q$);
select pg_temp.chk('admin_list_users:C-admin', 'authenticated', :C, $q$select * from public.admin_list_users(null, 'admin')$q$);
select pg_temp.chk('admin_list_users:C-new7', 'authenticated', :C, $q$select * from public.admin_list_users(null, 'new7')$q$);
select pg_temp.chk('admin_list_users:C-reported', 'authenticated', :C, $q$select * from public.admin_list_users(null, 'reported')$q$);
select pg_temp.chk('admin_list_users:C-search', 'authenticated', :C, $q$select * from public.admin_list_users('alp')$q$);
select pg_temp.chk('admin_list_users:C-verified-oldest', 'authenticated', :C, $q$select * from public.admin_list_users(null, 'all', 20, 0, null, 'yes', null, 'oldest')$q$);
select pg_temp.chk('admin_list_users:C-role-page', 'authenticated', :C, $q$select * from public.admin_list_users(null, 'all', 2, 1, 'member')$q$);
select pg_temp.chk('admin_list_users:B-forbidden', 'authenticated', :B, $q$select * from public.admin_list_users()$q$);

select 'acl:' || p.oid::regprocedure::text || E'\t' || to_json(coalesce(p.proacl::text, 'default'))::text
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('get_public_authors','get_user_combo_meta','list_community_drafts','list_community_tier_lists',
  'list_comments','get_public_profile_v2','following_feed','list_notifications','admin_user_detail',
  'admin_user_stats','admin_list_users')
order by 1;
