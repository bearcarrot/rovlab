-- Rollback snapshot of the live author RPCs, captured 2026-11-28 (read-only) from Supabase project mttcdaiwuasnkqlxbeqs.
-- Rollback for 20261128120000_community_creator_identity_apply + 20261128130000_supporter_badge.
-- admin_user_stats / admin_list_users were captured 2026-11-29 (same method) when the admin Users page got the supporter card + filter.
-- Each definition between the >>> / <<< markers is byte-identical to pg_get_functiondef() at capture time (md5 checked).
-- Grants mirror each function's proacl at capture time (list_comments also had PUBLIC execute).
-- Run in ONE transaction (psql -1 / single SQL editor run). Not a migration: do not put it in supabase/migrations/.

-- ---------- get_public_authors(uuid[]) ----------
drop function if exists public.get_public_authors(uuid[]);
-- >>> get_public_authors
CREATE OR REPLACE FUNCTION public.get_public_authors(p_ids uuid[])
 RETURNS TABLE(id uuid, handle text, display_name text, avatar_url text, verified_category text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id, p.handle, p.display_name, p.avatar_url, p.verified_category
  from public.profiles p
  where p.id = any (p_ids)
    and (
      p.id = (select auth.uid())
      or exists (
        select 1 from public.user_builds b
        where b.owner_id = p.id and b.is_public and not b.hidden
      )
    )
  limit 100
$function$
-- <<< get_public_authors
;
revoke all on function public.get_public_authors(uuid[]) from public;
grant execute on function public.get_public_authors(uuid[]) to anon, authenticated;
grant execute on function public.get_public_authors(uuid[]) to service_role;

-- ---------- get_user_combo_meta(uuid[]) ----------
drop function if exists public.get_user_combo_meta(uuid[]);
-- >>> get_user_combo_meta
CREATE OR REPLACE FUNCTION public.get_user_combo_meta(p_ids uuid[])
 RETURNS TABLE(combo_id uuid, like_count integer, dislike_count integer, my_value smallint, author_handle text, author_name text, author_verified_rank text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id,
         (count(*) filter (where r.value = 1))::int,
         (count(*) filter (where r.value = -1))::int,
         max(r.value) filter (where r.user_id = (select auth.uid())),
         max(p.handle),
         max(p.display_name),
         max(case when p.verified_rank_expires_at > now() then p.verified_rank
                  when p.rank_code is distinct from p.verified_rank then p.rank_code else null end)
  from public.user_combos c
  left join public.user_combo_reactions r on r.combo_id = c.id
  left join public.profiles p on p.id = c.owner_id
  where c.id = any (p_ids)
    and ((c.is_public and not c.hidden) or c.owner_id = (select auth.uid()))
  group by c.id
  limit 100
$function$
-- <<< get_user_combo_meta
;
revoke all on function public.get_user_combo_meta(uuid[]) from public;
grant execute on function public.get_user_combo_meta(uuid[]) to anon, authenticated;
grant execute on function public.get_user_combo_meta(uuid[]) to service_role;

-- ---------- list_community_drafts(text, text, integer, integer, uuid) ----------
drop function if exists public.list_community_drafts(text, text, integer, integer, uuid);
-- >>> list_community_drafts
CREATE OR REPLACE FUNCTION public.list_community_drafts(p_sort text DEFAULT 'new'::text, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_only_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, owner_id uuid, author_name text, handle text, avatar_url text, title text, description text, format text, global_ban_pick boolean, game7_rule text, version integer, like_count integer, dislike_count integer, my_value smallint, published_at timestamp with time zone, updated_at timestamp with time zone, series jsonb, verified_category text, verified_rank text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.owner_id, p.display_name, p.handle, p.avatar_url,
         c.title, c.description, c.format, c.global_ban_pick, c.game7_rule,
         c.version, c.like_count, c.dislike_count,
         (select r.value from public.community_draft_reactions r where r.draft_id = c.id and r.user_id = auth.uid()),
         c.published_at, c.updated_at,
         case when p_only_id is not null then c.series end,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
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
$function$
-- <<< list_community_drafts
;
revoke all on function public.list_community_drafts(text, text, integer, integer, uuid) from public;
grant execute on function public.list_community_drafts(text, text, integer, integer, uuid) to anon, authenticated;
grant execute on function public.list_community_drafts(text, text, integer, integer, uuid) to service_role;

-- ---------- list_community_tier_lists(text, text, integer, integer, uuid) ----------
drop function if exists public.list_community_tier_lists(text, text, integer, integer, uuid);
-- >>> list_community_tier_lists
CREATE OR REPLACE FUNCTION public.list_community_tier_lists(p_sort text DEFAULT 'new'::text, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_only_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, owner_id uuid, author_name text, handle text, avatar_url text, title text, description text, patch text, version integer, hero_count integer, preview jsonb, like_count integer, dislike_count integer, my_value smallint, published_at timestamp with time zone, updated_at timestamp with time zone, data jsonb, verified_category text, verified_rank text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.owner_id, p.display_name, p.handle, p.avatar_url,
         c.title, c.description, c.patch, c.version, public.tier_hero_count(c.data), public.tier_preview(c.data, 6),
         c.like_count, c.dislike_count,
         (select r.value from public.community_tier_list_reactions r where r.list_id = c.id and r.user_id = auth.uid()),
         c.published_at, c.updated_at,
         case when p_only_id is not null then c.data end,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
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
$function$
-- <<< list_community_tier_lists
;
revoke all on function public.list_community_tier_lists(text, text, integer, integer, uuid) from public;
grant execute on function public.list_community_tier_lists(text, text, integer, integer, uuid) to anon, authenticated;
grant execute on function public.list_community_tier_lists(text, text, integer, integer, uuid) to service_role;

-- ---------- list_comments(text, uuid, text, integer, integer, uuid) ----------
drop function if exists public.list_comments(text, uuid, text, integer, integer, uuid);
-- >>> list_comments
CREATE OR REPLACE FUNCTION public.list_comments(p_hero_slug text, p_parent_id uuid DEFAULT NULL::uuid, p_sort text DEFAULT 'top'::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_only_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, parent_id uuid, user_id uuid, author_name text, handle text, avatar_url text, is_admin boolean, author_role text, reply_to_name text, reply_to_handle text, body text, created_at timestamp with time zone, edited_at timestamp with time zone, pinned boolean, hidden boolean, like_count integer, dislike_count integer, reply_count integer, emoji_counts jsonb, my_value smallint, my_emojis text[], verified_category text, rank_code text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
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
$function$
-- <<< list_comments
;
grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to public;
grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to anon, authenticated;
grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to service_role;

-- ---------- get_public_profile_v2(uuid) ----------
drop function if exists public.get_public_profile_v2(uuid);
-- >>> get_public_profile_v2
CREATE OR REPLACE FUNCTION public.get_public_profile_v2(p_id uuid)
 RETURNS TABLE(id uuid, handle text, display_name text, avatar_url text, bio text, preferred_roles text[], preferred_lanes text[], preferred_heroes uuid[], game_name text, contact text, contact_links jsonb, created_at timestamp with time zone, verified_category text, verified_rank text, rank_code text, verified_rank_expires_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    p.verified_rank_expires_at
  from public.profiles p
  where p.id = p_id;
$function$
-- <<< get_public_profile_v2
;
revoke all on function public.get_public_profile_v2(uuid) from public;
grant execute on function public.get_public_profile_v2(uuid) to anon, authenticated;
grant execute on function public.get_public_profile_v2(uuid) to service_role;

-- ---------- following_feed(integer, integer) ----------
drop function if exists public.following_feed(integer, integer);
-- >>> following_feed
CREATE OR REPLACE FUNCTION public.following_feed(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, hero_slug text, body text, created_at timestamp with time zone, parent_id uuid, user_id uuid, author_name text, handle text, avatar_url text, verified_category text, rank_code text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.hero_slug, c.body, c.created_at, c.parent_id, c.user_id, p.display_name, p.handle, p.avatar_url,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.comments c
  join public.follows f on f.followee_id = c.user_id and f.follower_id = auth.uid()
  join public.profiles p on p.id = c.user_id
  where c.hidden = false and c.hero_slug is not null
  order by c.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$function$
-- <<< following_feed
;
revoke all on function public.following_feed(integer, integer) from public;
revoke all on function public.following_feed(integer, integer) from anon;
grant execute on function public.following_feed(integer, integer) to authenticated;
grant execute on function public.following_feed(integer, integer) to service_role;

-- ---------- list_notifications(integer) ----------
drop function if exists public.list_notifications(integer);
-- >>> list_notifications
CREATE OR REPLACE FUNCTION public.list_notifications(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, type text, actor_id uuid, actor_name text, actor_handle text, comment_id uuid, hero_slug text, created_at timestamp with time zone, read_at timestamp with time zone, actor_verified_category text, actor_avatar_url text, actor_verified_rank text, actor_rank_code text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    p.rank_code
  from public.notifications n
  join public.profiles p on p.id = n.actor_id
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit least(greatest(p_limit, 1), 100)
$function$
-- <<< list_notifications
;
revoke all on function public.list_notifications(integer) from public;
revoke all on function public.list_notifications(integer) from anon;
grant execute on function public.list_notifications(integer) to authenticated;
grant execute on function public.list_notifications(integer) to service_role;

-- ---------- admin_user_detail(uuid) ----------
-- >>> admin_user_detail
CREATE OR REPLACE FUNCTION public.admin_user_detail(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$
-- <<< admin_user_detail
;
revoke all on function public.admin_user_detail(uuid) from public;
revoke all on function public.admin_user_detail(uuid) from anon;
grant execute on function public.admin_user_detail(uuid) to authenticated;
grant execute on function public.admin_user_detail(uuid) to service_role;

-- ---------- admin_user_stats() ---------- (captured 2026-11-29; same signature and return type, so no drop)
-- >>> admin_user_stats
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
    'suspended', (select count(*) from public.profiles where account_status = 'suspended')
  );
end $function$
-- <<< admin_user_stats
;
revoke all on function public.admin_user_stats() from public;
revoke all on function public.admin_user_stats() from anon;
grant execute on function public.admin_user_stats() to authenticated;
grant execute on function public.admin_user_stats() to service_role;

-- ---------- admin_list_users(text, text, integer, integer, text, text, text, text) ---------- (captured 2026-11-29; same signature and return type, so no drop)
-- >>> admin_list_users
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
-- <<< admin_list_users
;
revoke all on function public.admin_list_users(text, text, integer, integer, text, text, text, text) from public;
revoke all on function public.admin_list_users(text, text, integer, integer, text, text, text, text) from anon;
grant execute on function public.admin_list_users(text, text, integer, integer, text, text, text, text) to authenticated;
grant execute on function public.admin_list_users(text, text, integer, integer, text, text, text, text) to service_role;

notify pgrst, 'reload schema';
