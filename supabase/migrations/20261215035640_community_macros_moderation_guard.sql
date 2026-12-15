-- Follow-up hardening for Community Macro moderation (applies after 20261213110000_admin_community_macro_guides.sql).
-- Additive and idempotent. Review and apply manually together with the two 20261213* macro migrations.
begin;

-- 1) Only admins may change `hidden`. Owners keep UPDATE on their own row (Cloud saves) but cannot un-hide
--    content an admin moderated, and cannot insert a row that is pre-flagged. Service/definer contexts
--    (auth.uid() is null) and the admin moderation RPCs (is_admin()) are unaffected.
create or replace function public.community_macros_guard_hidden()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.hidden := false;
    else
      new.hidden := old.hidden;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.community_macros_guard_hidden() from public, anon, authenticated;

drop trigger if exists community_macros_guard_hidden on public.community_macros;
create trigger community_macros_guard_hidden
  before insert or update on public.community_macros
  for each row execute function public.community_macros_guard_hidden();

-- 2) Admin-hidden macros are no longer readable through direct REST by anyone but their owner and admins.
drop policy if exists "read public or own community macros" on public.community_macros;
create policy "read public or own community macros"
  on public.community_macros for select to anon, authenticated
  using (
    (visibility = 'public' and not hidden)
    or owner_id = (select auth.uid())
    or (select public.is_admin())
  );

-- 3) Admin search: treat the search text literally (escape LIKE wildcards).
create or replace function public.admin_list_community_macros(p_q text default null, p_limit integer default 100)
returns table(id uuid, owner_id uuid, title text, description text, step_count integer, version integer, hidden boolean, published_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare
  v_q text := nullif(btrim(coalesce(p_q,'')),'');
  v_like text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q,'\','\\'),'%','\%'),'_','\_') || '%';
  end if;
  return query select m.id,m.owner_id,m.title,m.description,m.step_count::integer,m.version,m.hidden,m.published_at
  from public.community_macros m
  where m.visibility='public' and (v_like is null or m.title ilike v_like or coalesce(m.description,'') ilike v_like)
  order by m.published_at desc limit least(greatest(coalesce(p_limit,100),1),200);
end $$;
revoke all on function public.admin_list_community_macros(text,integer) from public,anon;
grant execute on function public.admin_list_community_macros(text,integer) to authenticated;

create or replace function public.admin_list_community_guides(p_q text default null,p_limit integer default 100)
returns table(id uuid,slug text,author_id uuid,title text,excerpt text,status text,published_at timestamptz,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare
  v_q text := nullif(btrim(coalesce(p_q,'')),'');
  v_like text;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q,'\','\\'),'%','\%'),'_','\_') || '%';
  end if;
  return query select g.id,g.slug,g.author_id,g.title,g.excerpt,g.status,g.published_at,g.updated_at
  from public.guides g
  where g.author_id is not null and g.status in ('published','hidden')
  and (v_like is null or g.title ilike v_like or coalesce(g.excerpt,'') ilike v_like)
  order by coalesce(g.published_at,g.updated_at) desc limit least(greatest(coalesce(p_limit,100),1),200);
end $$;
revoke all on function public.admin_list_community_guides(text,integer) from public,anon;
grant execute on function public.admin_list_community_guides(text,integer) to authenticated;

notify pgrst, 'reload schema';
commit;
