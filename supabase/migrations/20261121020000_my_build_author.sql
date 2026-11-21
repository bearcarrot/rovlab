-- Let an authenticated user resolve their own author identity on private builds.
-- Public builds continue to expose author identity only through the existing public-build condition.
-- No table data, RLS policy, or client profile access is changed.

create or replace function public.get_public_authors(p_ids uuid[])
returns table(id uuid, handle text, display_name text, avatar_url text, verified_category text)
language sql stable security definer set search_path = '' as $$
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
$$;

-- Preserve the existing execute grants: anon/authenticated/service_role.
-- Rollback: restore the previous get_public_authors(uuid[]) function body from the live definition before this migration.
