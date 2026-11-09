-- Admin-only like/dislike counts for Item Builds and Combos (including hidden ones).
-- Why: user_build_reactions / user_combo_reactions are RLS-limited to the caller's own rows, and the public stats RPCs
-- (get_user_build_reaction_stats / get_user_combo_meta) skip hidden items - so the admin Community page could not show
-- vote counts for builds/combos, nor sort by them.
-- p_kind: 'build' | 'combo'. Returns one row per existing id (<= 200). Same is_admin() guard as admin_list_community_content.
-- Read-only (stable), additive: no table, policy or data is changed. NOT yet applied to any database - review and apply first.

create or replace function public.admin_content_reaction_stats(p_kind text, p_ids uuid[])
returns table (id uuid, like_count integer, dislike_count integer)
language plpgsql stable security definer set search_path to '' as $fn$
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception using message = 'ไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  if p_kind = 'build' then
    return query
      select b.id,
             (count(*) filter (where r.value = 1))::int,
             (count(*) filter (where r.value = -1))::int
      from public.user_builds b
      left join public.user_build_reactions r on r.build_id = b.id
      where b.id = any (p_ids)
      group by b.id
      limit 200;
  elsif p_kind = 'combo' then
    return query
      select c.id,
             (count(*) filter (where r.value = 1))::int,
             (count(*) filter (where r.value = -1))::int
      from public.user_combos c
      left join public.user_combo_reactions r on r.combo_id = c.id
      where c.id = any (p_ids)
      group by c.id
      limit 200;
  else
    raise exception using message = 'ชนิดเนื้อหาไม่ถูกต้อง', detail = 'INVALID_KIND', errcode = 'P0001';
  end if;
end $fn$;
revoke all on function public.admin_content_reaction_stats(text, uuid[]) from public, anon;
grant execute on function public.admin_content_reaction_stats(text, uuid[]) to authenticated;
