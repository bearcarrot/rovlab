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
         p.rank_code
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
         max(p.rank_code)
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
