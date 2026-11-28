-- Re-issue of 20261109_community_creator_identity.sql, which was never applied in production.
-- Reviewed 2026-11-28 against the live definitions (see docs/superpowers/specs/2026-11-28-supporter-badge-design.md §12):
-- same SQL, plus the PostgREST schema reload. Rollback: supabase/rollback/20261128_author_rpcs_before.sql.

-- Keep Community creator identity consistent without per-card profile queries.
-- Public author data is returned in one batch for Item Build and Guide surfaces.
drop function if exists public.get_public_authors(uuid[]);
create function public.get_public_authors(p_ids uuid[])
returns table (
  id uuid, handle text, display_name text, avatar_url text,
  verified_category text, verified_rank text, rank_code text
)
language sql stable security definer set search_path = '' as $fn$
  select p.id, p.handle, p.display_name, p.avatar_url, p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         case
           when p.verified_rank is not null and (p.verified_rank_expires_at is null or p.verified_rank_expires_at > now()) then p.verified_rank
           when p.rank_code is distinct from p.verified_rank then p.rank_code
           else null
         end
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
grant execute on function public.get_public_authors(uuid[]) to anon, authenticated;

-- Combo metadata includes the same public creator fields as Draft and Tier List.
drop function if exists public.get_user_combo_meta(uuid[]);
create function public.get_user_combo_meta(p_ids uuid[])
returns table (
  combo_id uuid, like_count integer, dislike_count integer, my_value smallint,
  author_id uuid, author_handle text, author_name text, author_avatar_url text,
  author_verified_category text, author_verified_rank text, author_rank_code text
)
language sql stable security definer set search_path = '' as $fn$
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
         end)
  from public.user_combos c
  left join public.user_combo_reactions r on r.combo_id = c.id
  left join public.profiles p on p.id = c.owner_id
  where c.id = any (p_ids)
    and ((c.is_public and not c.hidden) or c.owner_id = (select auth.uid()))
  group by c.id, c.owner_id
  limit 100
$fn$;
revoke all on function public.get_user_combo_meta(uuid[]) from public;
grant execute on function public.get_user_combo_meta(uuid[]) to anon, authenticated;


-- Draft and Tier List also expose the selected public rank, while suppressing an expired
-- verified rank when the selected rank is merely the stale verified value.
drop function if exists public.list_community_drafts(text, text, integer, integer, uuid);
create function public.list_community_drafts(
  p_sort text default 'new', p_q text default null,
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (
  id uuid, owner_id uuid, author_name text, handle text, avatar_url text,
  title text, description text, format text, global_ban_pick boolean, game7_rule text,
  version integer, like_count integer, dislike_count integer, my_value smallint,
  published_at timestamptz, updated_at timestamptz, series jsonb,
  verified_category text, verified_rank text, rank_code text)
language sql stable security definer set search_path to '' as $$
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
         end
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
$$;
revoke all on function public.list_community_drafts(text, text, integer, integer, uuid) from public;
grant execute on function public.list_community_drafts(text, text, integer, integer, uuid) to anon, authenticated;

drop function if exists public.list_community_tier_lists(text, text, integer, integer, uuid);
create function public.list_community_tier_lists(
  p_sort text default 'new', p_q text default null,
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (
  id uuid, owner_id uuid, author_name text, handle text, avatar_url text,
  title text, description text, patch text, version integer, hero_count integer, preview jsonb,
  like_count integer, dislike_count integer, my_value smallint,
  published_at timestamptz, updated_at timestamptz, data jsonb,
  verified_category text, verified_rank text, rank_code text)
language sql stable security definer set search_path to '' as $$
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
         end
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
$$;
revoke all on function public.list_community_tier_lists(text, text, integer, integer, uuid) from public;
grant execute on function public.list_community_tier_lists(text, text, integer, integer, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
