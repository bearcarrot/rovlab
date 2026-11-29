-- Supporter badge (spec: docs/superpowers/specs/2026-11-28-supporter-badge-design.md).
-- Donors get a permanent "ผู้สนับสนุน" badge: any amount, no perks, no amount stored.
-- Requires 20261128120000_community_creator_identity_apply.sql (four functions below start from its definitions);
-- the other four start from the live definitions in supabase/rollback/20261128_author_rpcs_before.sql.
-- Every author RPC change is additive: same name, arguments, defaults and grants, one boolean appended last.
-- Admin Users page: admin_user_stats gains a 'supporters' count, admin_list_users a p_filter = 'supporter' branch.
-- Rollback of this migration only, in this order, in one transaction (the functions must stop reading supporters
-- before the table goes; they record no dependency on it, so dropping it first would succeed and then break 8 RPCs):
--   1. run supabase/rollback/20261128_author_rpcs_before.sql (restores the definitions from before 20261128120000,
--      plus admin_user_stats / admin_list_users)
--   2. re-apply 20261128120000_community_creator_identity_apply.sql (skip this step to roll back both migrations)
--   3. drop function public.admin_set_supporter(uuid, boolean, text), public.get_my_supporter_status();
--   4. drop table public.supporters;
--   5. restore admin_audit_log_action_check without the two supporter actions (delete their audit rows first)

-- ---------- data ----------
create table public.supporters (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null
);
alter table public.supporters enable row level security;
-- No policies: only the SECURITY DEFINER functions below read or write it.
revoke all on table public.supporters from public, anon, authenticated;

alter table public.admin_audit_log
  drop constraint admin_audit_log_action_check,
  add constraint admin_audit_log_action_check check (action = any (array['grant_admin', 'revoke_admin', 'remove_avatar', 'clear_bio', 'clear_game_name', 'clear_contacts', 'hide_comments', 'unhide_comments', 'set_role', 'grant_verification', 'update_verification', 'revoke_verification', 'suspend_account', 'reinstate_account', 'pin_comment', 'unpin_comment', 'hide_comment', 'unhide_comment', 'hide_community_draft', 'unhide_community_draft', 'delete_community_draft', 'hide_tier_list', 'unhide_tier_list', 'delete_tier_list', 'manage_pro_source', 'grant_supporter', 'revoke_supporter']));

-- ---------- admin + self RPCs ----------
create function public.admin_set_supporter(p_id uuid, p_on boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 200);
  v_rows integer;
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  if p_id is null or p_on is null or not exists (select 1 from public.profiles p where p.id = p_id) then
    raise exception using message = 'ไม่พบผู้ใช้', detail = 'NOT_FOUND', errcode = 'P0001';
  end if;

  if p_on then
    insert into public.supporters (user_id, granted_by) values (p_id, auth.uid())
    on conflict (user_id) do nothing;
  else
    delete from public.supporters s where s.user_id = p_id;
  end if;
  get diagnostics v_rows = row_count;

  -- Granting an existing supporter or revoking a non-supporter changes nothing and is not logged.
  if v_rows > 0 then
    insert into public.admin_audit_log (admin_id, action, target_user_id, meta)
    values (auth.uid(), case when p_on then 'grant_supporter' else 'revoke_supporter' end, p_id,
            jsonb_build_object('reason', v_note)); -- 'reason' like every other admin action, so the history shows it
  end if;
end;
$fn$;
revoke all on function public.admin_set_supporter(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_supporter(uuid, boolean, text) to authenticated, service_role;

-- Own profile (/profile) reads profiles directly and cannot see supporters.
create function public.get_my_supporter_status()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (select 1 from public.supporters s where s.user_id = (select auth.uid()))
$fn$;
revoke all on function public.get_my_supporter_status() from public, anon;
grant execute on function public.get_my_supporter_status() to authenticated, service_role;

-- ---------- admin_user_detail (jsonb: new key, create or replace keeps grants) ----------
create or replace function public.admin_user_detail(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare r jsonb;
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  select jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'handle', p.handle,
    'avatar_url', p.avatar_url,
    'bio', p.bio,
    'game_name', p.game_name,
    'contact_links', coalesce(p.contact_links, '[]'::jsonb),
    'created_at', p.created_at,
    'email', u.email,
    'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at,
    'auth_provider', u.raw_app_meta_data ->> 'provider',
    'is_admin', exists (select 1 from public.admin_users a where a.user_id = p.id and a.role in ('admin', 'super_admin')),
    'role', coalesce((select a.role from public.admin_users a where a.user_id = p.id), 'member'),
    'account_status', p.account_status,
    'verified_category', p.verified_category,
    'is_supporter', exists (select 1 from public.supporters s where s.user_id = p.id),
    'verification', (select jsonb_build_object(
        'category', v.category, 'public_links', v.public_links, 'reason', v.reason,
        'evidence_ref', v.evidence_ref, 'verified_at', v.verified_at, 'approved_by', v.approved_by,
        'approved_by_name', (select ap.display_name from public.profiles ap where ap.id = v.approved_by),
        'revoked_at', v.revoked_at, 'revoke_reason', v.revoke_reason)
      from public.creator_verifications v where v.user_id = p.id),
    'last_active_at', (select max(e.created_at) from public.user_activity_events e where e.user_id = p.id),
    'counts', jsonb_build_object(
      'drafts', (select count(*) from public.saved_drafts d where d.user_id = p.id),
      'public_drafts', (select count(*) from public.saved_drafts d where d.user_id = p.id and d.visibility = 'public'),
      'tier_lists', (select count(*) from public.user_tier_lists t where t.user_id = p.id),
      'public_tier_lists', (select count(*) from public.user_tier_lists t where t.user_id = p.id and t.visibility = 'public'),
      'comments', (select count(*) from public.comments c where c.user_id = p.id),
      'hidden_comments', (select count(*) from public.comments c where c.user_id = p.id and c.hidden),
      'reports_received', (select count(*) from public.comment_reports rr
                             join public.comments cc on cc.id = rr.comment_id where cc.user_id = p.id),
      'combos', (select count(*) from public.user_combos x where x.owner_id = p.id),
      'public_combos', (select count(*) from public.user_combos x where x.owner_id = p.id and x.is_public and not x.hidden),
      'hidden_combos', (select count(*) from public.user_combos x where x.owner_id = p.id and x.hidden),
      'builds', (select count(*) from public.user_builds x where x.owner_id = p.id),
      'public_builds', (select count(*) from public.user_builds x where x.owner_id = p.id and x.is_public and not x.hidden),
      'hidden_builds', (select count(*) from public.user_builds x where x.owner_id = p.id and x.hidden),
      'hidden_drafts', (select count(*) from public.community_drafts x where x.owner_id = p.id and x.hidden),
      'hidden_tier_lists', (select count(*) from public.community_tier_lists x where x.owner_id = p.id and x.hidden),
      'matches', (select count(*) from public.match_results m where m.user_id = p.id)
    ),
    'activity_30d', coalesce((
      select jsonb_object_agg(x.event_type, x.n)
      from (select e.event_type, count(*) as n
              from public.user_activity_events e
             where e.user_id = p.id and e.created_at >= now() - interval '30 days'
             group by e.event_type) x
    ), '{}'::jsonb),
    'recent_comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'body', left(c.body, 300), 'hero_slug', c.hero_slug,
               'hidden', c.hidden, 'created_at', c.created_at) order by c.created_at desc)
      from (select c0.* from public.comments c0 where c0.user_id = p.id order by c0.created_at desc limit 10) c
    ), '[]'::jsonb),
    'recent_content', coalesce((
      select jsonb_agg(jsonb_build_object(
               'kind', z.kind, 'id', z.id, 'title', z.title, 'public', z.is_pub, 'hidden', z.hid, 'created_at', z.ts)
             order by z.ts desc nulls last)
      from (
        (select 'combo'::text as kind, c.id, left(c.name, 80) as title, c.is_public as is_pub, c.hidden as hid, c.created_at as ts
           from public.user_combos c where c.owner_id = p.id order by c.created_at desc limit 5)
        union all
        (select 'build'::text, b.id, left(b.name, 80), b.is_public, b.hidden, b.created_at
           from public.user_builds b where b.owner_id = p.id order by b.created_at desc limit 5)
        union all
        (select 'draft'::text, d.id, left(d.title, 80), true, d.hidden, d.published_at
           from public.community_drafts d where d.owner_id = p.id order by d.published_at desc limit 5)
        union all
        (select 'tier_list'::text, t.id, left(t.title, 80), true, t.hidden, t.published_at
           from public.community_tier_lists t where t.owner_id = p.id order by t.published_at desc limit 5)
      ) z
    ), '[]'::jsonb),
    'reports', coalesce((
      select jsonb_agg(jsonb_build_object(
               'comment_id', q.comment_id, 'reason', q.reason,
               'detail', left(coalesce(q.detail, ''), 300), 'created_at', q.created_at) order by q.created_at desc)
      from (select rr.* from public.comment_reports rr
              join public.comments cc on cc.id = rr.comment_id
             where cc.user_id = p.id order by rr.created_at desc limit 10) q
    ), '[]'::jsonb)
  )
  into r
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = p_id;

  if r is null then
    raise exception using message = 'ไม่พบผู้ใช้', detail = 'NOT_FOUND', errcode = 'P0001';
  end if;
  return r;
end;
$fn$;

-- ---------- list_comments (keeps the PUBLIC execute it has in production) ----------
drop function if exists public.list_comments(text, uuid, text, integer, integer, uuid);
create function public.list_comments(p_hero_slug text, p_parent_id uuid default null, p_sort text default 'top',
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (id uuid, parent_id uuid, user_id uuid, author_name text, handle text, avatar_url text, is_admin boolean,
  author_role text, reply_to_name text, reply_to_handle text, body text, created_at timestamptz, edited_at timestamptz,
  pinned boolean, hidden boolean, like_count integer, dislike_count integer, reply_count integer, emoji_counts jsonb,
  my_value smallint, my_emojis text[], verified_category text, rank_code text, is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select c.id, c.parent_id, c.user_id, p.display_name, p.handle, p.avatar_url,
         exists (
           select 1 from public.admin_users existing_role
           where existing_role.user_id = c.user_id
             and existing_role.role in ('admin', 'super_admin')
         ),
         coalesce(a.role, 'member'),
         rp.display_name, rp.handle, c.body, c.created_at, c.edited_at, c.pinned, c.hidden,
         c.like_count, c.dislike_count, c.reply_count, c.emoji_counts,
         (select r.value from public.comment_reactions r where r.comment_id = c.id and r.user_id = auth.uid()),
         coalesce((select array_agg(e.emoji) from public.comment_emojis e where e.comment_id = c.id and e.user_id = auth.uid()), '{}'::text[]),
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end,
         exists (select 1 from public.supporters s where s.user_id = c.user_id)
  from public.comments c
  join public.profiles p on p.id = c.user_id
  left join public.admin_users a on a.user_id = c.user_id
  left join public.profiles rp on rp.id = c.reply_to_user_id
  where c.hero_slug = p_hero_slug
    and (
      (p_only_id is not null and c.id = p_only_id)
      or (p_only_id is null and ((p_parent_id is null and c.parent_id is null) or c.parent_id = p_parent_id))
    )
    and (c.hidden = false or c.user_id = auth.uid() or public.is_moderator())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.user_id)
  order by
    (c.pinned and p_parent_id is null) desc,
    case when p_parent_id is null and p_sort = 'top' then (c.like_count - c.dislike_count) end desc nulls last,
    case when p_parent_id is not null then c.created_at end asc nulls last,
    c.created_at desc
  limit least(greatest(p_limit, 1), 101) offset greatest(p_offset, 0)
$fn$;
revoke all on function public.list_comments(text, uuid, text, integer, integer, uuid) from public;
grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to anon, authenticated, service_role;
grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to public;

-- ---------- list_community_drafts (from 20261128120000) ----------
drop function if exists public.list_community_drafts(text, text, integer, integer, uuid);
create function public.list_community_drafts(
  p_sort text default 'new', p_q text default null,
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (
  id uuid, owner_id uuid, author_name text, handle text, avatar_url text,
  title text, description text, format text, global_ban_pick boolean, game7_rule text,
  version integer, like_count integer, dislike_count integer, my_value smallint,
  published_at timestamptz, updated_at timestamptz, series jsonb,
  verified_category text, verified_rank text, rank_code text, is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select c.id, c.owner_id, p.display_name, p.handle, p.avatar_url,
         c.title, c.description, c.format, c.global_ban_pick, c.game7_rule,
         c.version, c.like_count, c.dislike_count,
         (select r.value from public.community_draft_reactions r where r.draft_id = c.id and r.user_id = auth.uid()),
         c.published_at, c.updated_at,
         case when p_only_id is not null then c.series end,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         case
           when p.verified_rank is not null and (p.verified_rank_expires_at is null or p.verified_rank_expires_at > now()) then p.verified_rank
           when p.rank_code is distinct from p.verified_rank then p.rank_code
           else null
         end,
         exists (select 1 from public.supporters s where s.user_id = c.owner_id)
  from public.community_drafts c
  join public.profiles p on p.id = c.owner_id
  where (p_only_id is null or c.id = p_only_id)
    and (c.hidden = false or c.owner_id = auth.uid() or public.is_admin())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.owner_id)
    and (
      p_q is null or btrim(p_q) = ''
      or c.title ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(c.description, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(p.handle, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
  order by
    case when p_sort = 'liked' then c.like_count end desc nulls last,
    case when p_sort = 'popular' then c.like_count - c.dislike_count end desc nulls last,
    c.published_at desc
  limit least(greatest(p_limit, 1), 51) offset greatest(p_offset, 0)
$fn$;
revoke all on function public.list_community_drafts(text, text, integer, integer, uuid) from public;
grant execute on function public.list_community_drafts(text, text, integer, integer, uuid) to anon, authenticated, service_role;

-- ---------- list_community_tier_lists (from 20261128120000) ----------
drop function if exists public.list_community_tier_lists(text, text, integer, integer, uuid);
create function public.list_community_tier_lists(
  p_sort text default 'new', p_q text default null,
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (
  id uuid, owner_id uuid, author_name text, handle text, avatar_url text,
  title text, description text, patch text, version integer, hero_count integer, preview jsonb,
  like_count integer, dislike_count integer, my_value smallint,
  published_at timestamptz, updated_at timestamptz, data jsonb,
  verified_category text, verified_rank text, rank_code text, is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select c.id, c.owner_id, p.display_name, p.handle, p.avatar_url,
         c.title, c.description, c.patch, c.version, public.tier_hero_count(c.data), public.tier_preview(c.data, 6),
         c.like_count, c.dislike_count,
         (select r.value from public.community_tier_list_reactions r where r.list_id = c.id and r.user_id = auth.uid()),
         c.published_at, c.updated_at,
         case when p_only_id is not null then c.data end,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         case
           when p.verified_rank is not null and (p.verified_rank_expires_at is null or p.verified_rank_expires_at > now()) then p.verified_rank
           when p.rank_code is distinct from p.verified_rank then p.rank_code
           else null
         end,
         exists (select 1 from public.supporters s where s.user_id = c.owner_id)
  from public.community_tier_lists c
  join public.profiles p on p.id = c.owner_id
  where (p_only_id is null or c.id = p_only_id)
    and (c.hidden = false or c.owner_id = auth.uid() or public.is_admin())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.owner_id)
    and (
      p_q is null or btrim(p_q) = ''
      or c.title ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(c.description, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or c.patch ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(p.handle, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
  order by
    case when p_sort = 'liked' then c.like_count end desc nulls last,
    case when p_sort = 'popular' then c.like_count - c.dislike_count end desc nulls last,
    c.published_at desc
  limit least(greatest(p_limit, 1), 51) offset greatest(p_offset, 0)
$fn$;
revoke all on function public.list_community_tier_lists(text, text, integer, integer, uuid) from public;
grant execute on function public.list_community_tier_lists(text, text, integer, integer, uuid) to anon, authenticated, service_role;

-- ---------- get_user_combo_meta (from 20261128120000) ----------
drop function if exists public.get_user_combo_meta(uuid[]);
create function public.get_user_combo_meta(p_ids uuid[])
returns table (
  combo_id uuid, like_count integer, dislike_count integer, my_value smallint,
  author_id uuid, author_handle text, author_name text, author_avatar_url text,
  author_verified_category text, author_verified_rank text, author_rank_code text, author_is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select c.id,
         (count(*) filter (where r.value = 1))::int,
         (count(*) filter (where r.value = -1))::int,
         max(r.value) filter (where r.user_id = (select auth.uid())),
         c.owner_id,
         max(p.handle),
         max(p.display_name),
         max(p.avatar_url),
         max(p.verified_category),
         max(case when p.verified_rank_expires_at > now() then p.verified_rank else null end),
         max(case
           when p.verified_rank is not null and (p.verified_rank_expires_at is null or p.verified_rank_expires_at > now()) then p.verified_rank
           when p.rank_code is distinct from p.verified_rank then p.rank_code
           else null
         end),
         exists (select 1 from public.supporters s where s.user_id = c.owner_id)
  from public.user_combos c
  left join public.user_combo_reactions r on r.combo_id = c.id
  left join public.profiles p on p.id = c.owner_id
  where c.id = any (p_ids)
    and ((c.is_public and not c.hidden) or c.owner_id = (select auth.uid()))
  group by c.id, c.owner_id
  limit 100
$fn$;
revoke all on function public.get_user_combo_meta(uuid[]) from public;
grant execute on function public.get_user_combo_meta(uuid[]) to anon, authenticated, service_role;

-- ---------- get_public_authors (from 20261128120000) ----------
drop function if exists public.get_public_authors(uuid[]);
create function public.get_public_authors(p_ids uuid[])
returns table (
  id uuid, handle text, display_name text, avatar_url text,
  verified_category text, verified_rank text, rank_code text, is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select p.id, p.handle, p.display_name, p.avatar_url, p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         case
           when p.verified_rank is not null and (p.verified_rank_expires_at is null or p.verified_rank_expires_at > now()) then p.verified_rank
           when p.rank_code is distinct from p.verified_rank then p.rank_code
           else null
         end,
         exists (select 1 from public.supporters s where s.user_id = p.id)
  from public.profiles p
  where p.id = any (p_ids)
    and (
      public.is_admin()
      or p.id = (select auth.uid())
      or exists (select 1 from public.user_builds b where b.owner_id = p.id and b.is_public and not b.hidden)
      or exists (select 1 from public.guides g where g.author_id = p.id and g.status = 'published')
      or exists (select 1 from public.community_drafts d where d.owner_id = p.id and not d.hidden)
      or exists (select 1 from public.community_tier_lists t where t.owner_id = p.id and not t.hidden)
      or exists (select 1 from public.user_combos c where c.owner_id = p.id and c.is_public and not c.hidden)
    )
  limit 100
$fn$;
revoke all on function public.get_public_authors(uuid[]) from public;
grant execute on function public.get_public_authors(uuid[]) to anon, authenticated, service_role;

-- ---------- get_public_profile_v2 ----------
drop function if exists public.get_public_profile_v2(uuid);
create function public.get_public_profile_v2(p_id uuid)
returns table (id uuid, handle text, display_name text, avatar_url text, bio text, preferred_roles text[],
  preferred_lanes text[], preferred_heroes uuid[], game_name text, contact text, contact_links jsonb, created_at timestamptz,
  verified_category text, verified_rank text, rank_code text, verified_rank_expires_at timestamptz, is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select
    p.id,
    p.handle,
    p.display_name,
    p.avatar_url,
    p.bio,
    p.preferred_roles,
    p.preferred_lanes,
    p.preferred_heroes,
    case when (select auth.uid()) is not null then p.game_name else null end,
    case when (select auth.uid()) is not null then p.contact else null end,
    case when (select auth.uid()) is not null then p.contact_links else '[]'::jsonb end,
    p.created_at,
    p.verified_category,
    case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
    p.rank_code,
    p.verified_rank_expires_at,
    exists (select 1 from public.supporters s where s.user_id = p.id)
  from public.profiles p
  where p.id = p_id;
$fn$;
revoke all on function public.get_public_profile_v2(uuid) from public;
grant execute on function public.get_public_profile_v2(uuid) to anon, authenticated, service_role;

-- ---------- following_feed (signed-in only) ----------
drop function if exists public.following_feed(integer, integer);
create function public.following_feed(p_limit integer default 20, p_offset integer default 0)
returns table (id uuid, hero_slug text, body text, created_at timestamptz, parent_id uuid, user_id uuid, author_name text,
  handle text, avatar_url text, verified_category text, rank_code text, is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select c.id, c.hero_slug, c.body, c.created_at, c.parent_id, c.user_id, p.display_name, p.handle, p.avatar_url,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end,
         exists (select 1 from public.supporters s where s.user_id = c.user_id)
  from public.comments c
  join public.follows f on f.followee_id = c.user_id and f.follower_id = auth.uid()
  join public.profiles p on p.id = c.user_id
  where c.hidden = false and c.hero_slug is not null
  order by c.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$fn$;
revoke all on function public.following_feed(integer, integer) from public, anon;
grant execute on function public.following_feed(integer, integer) to authenticated, service_role;

-- ---------- list_notifications (signed-in only) ----------
drop function if exists public.list_notifications(integer);
create function public.list_notifications(p_limit integer default 50)
returns table (id uuid, type text, actor_id uuid, actor_name text, actor_handle text, comment_id uuid, hero_slug text,
  created_at timestamptz, read_at timestamptz, actor_verified_category text, actor_avatar_url text,
  actor_verified_rank text, actor_rank_code text, actor_is_supporter boolean)
language sql
stable
security definer
set search_path = ''
as $fn$
  select
    n.id,
    n.type,
    n.actor_id,
    p.display_name,
    p.handle,
    n.comment_id,
    n.hero_slug,
    n.created_at,
    n.read_at,
    p.verified_category,
    p.avatar_url,
    case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
    p.rank_code,
    exists (select 1 from public.supporters s where s.user_id = n.actor_id)
  from public.notifications n
  join public.profiles p on p.id = n.actor_id
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit least(greatest(p_limit, 1), 100)
$fn$;
revoke all on function public.list_notifications(integer) from public, anon;
grant execute on function public.list_notifications(integer) to authenticated, service_role;

-- ---------- admin Users page: supporter card (admin_user_stats) + supporter filter (admin_list_users) ----------
-- Live definitions (rollback snapshot) with one addition each. Same signature and return type: create or replace keeps
-- the grants. admin_list_users keeps production's search-escape line exactly as it is live (see the snapshot).
CREATE OR REPLACE FUNCTION public.admin_user_stats()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.profiles),
    'verified', (select count(*) from public.profiles where verified_category is not null),
    'moderators', (select count(*) from public.admin_users where role = 'moderator'),
    'admins', (select count(*) from public.admin_users where role in ('admin', 'super_admin')),
    'suspended', (select count(*) from public.profiles where account_status = 'suspended'),
    'supporters', (select count(*) from public.supporters)
  );
end $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_users(p_q text DEFAULT NULL::text, p_filter text DEFAULT 'all'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_role text DEFAULT NULL::text, p_verified text DEFAULT NULL::text, p_status text DEFAULT NULL::text, p_sort text DEFAULT 'newest'::text)
 RETURNS TABLE(id uuid, display_name text, handle text, avatar_url text, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, is_admin boolean, last_active_at timestamp with time zone, draft_count bigint, tier_list_count bigint, comment_count bigint, report_count bigint, total_count bigint, role text, verified_category text, account_status text, combo_count bigint, build_count bigint, rank_code text, verified_rank text, verified_rank_expires_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_q text := nullif(btrim(coalesce(p_q, '')), '');
  v_like text;
  v_sort text := case when p_sort in ('oldest', 'sign_in', 'reported') then p_sort else 'newest' end;
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%';
  end if;
  return query
  with base as (
    select p.id as uid, p.display_name as dn, p.handle as hd, p.avatar_url as av, u.email::text as em,
           p.created_at as ca, u.last_sign_in_at as ls,
           coalesce(ar.role, 'member') as rl, p.verified_category as vc, p.account_status as st,
           p.rank_code as rc,
           case when p.verified_rank_expires_at > now() then p.verified_rank else null end as vr,
           case when p.verified_rank_expires_at > now() then p.verified_rank_expires_at else null end as vre,
           coalesce(rp.n, 0) as rep
    from public.profiles p
    left join auth.users u on u.id = p.id
    left join public.admin_users ar on ar.user_id = p.id
    left join (
      select c.user_id as uid, count(*) as n
      from public.comment_reports r join public.comments c on c.id = r.comment_id
      group by c.user_id
    ) rp on rp.uid = p.id
    where v_like is null
       or p.display_name ilike v_like or p.handle ilike v_like or u.email ilike v_like
  ), filtered as (
    select b.*, count(*) over () as tot
    from base b
    where case coalesce(p_filter, 'all')
            when 'admin' then b.rl in ('admin', 'super_admin')
            when 'new7' then b.ca >= now() - interval '7 days'
            when 'reported' then b.rep > 0
            when 'supporter' then exists (select 1 from public.supporters s where s.user_id = b.uid)
            else true
          end
      and (p_role is null or b.rl = p_role)
      and (p_verified is null or (p_verified = 'yes' and b.vc is not null) or (p_verified = 'no' and b.vc is null))
      and (p_status is null or b.st = p_status)
  )
  select f.uid, f.dn, f.hd, f.av, f.em, f.ca, f.ls, (f.rl in ('admin', 'super_admin')),
         (select max(e.created_at) from public.user_activity_events e where e.user_id = f.uid),
         (select count(*) from public.saved_drafts d where d.user_id = f.uid),
         (select count(*) from public.user_tier_lists t where t.user_id = f.uid),
         (select count(*) from public.comments c where c.user_id = f.uid),
         f.rep, f.tot, f.rl, f.vc, f.st,
         (select count(*) from public.user_combos x where x.owner_id = f.uid),
         (select count(*) from public.user_builds x where x.owner_id = f.uid),
         f.rc, f.vr, f.vre
  from filtered f
  order by
    case when v_sort = 'oldest' then f.ca end asc nulls last,
    case when v_sort = 'sign_in' then f.ls end desc nulls last,
    case when v_sort = 'reported' then f.rep end desc nulls last,
    f.ca desc, f.uid
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$function$
;

notify pgrst, 'reload schema';
