-- Extend the existing centralized Community reports to public Macro Planner scenarios.
-- Additive only: keeps the same RPC-only report model and existing rate limits.
alter table public.community_content_reports
  drop constraint if exists community_content_reports_content_kind_check;
alter table public.community_content_reports
  add constraint community_content_reports_content_kind_check
  check (content_kind in ('draft', 'tier_list', 'combo', 'build', 'macro'));

create or replace function public.submit_community_content_report(
  p_kind text,
  p_content_id uuid,
  p_reason text,
  p_detail text default null
) returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_exists boolean := false;
  v_id uuid;
begin
  if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
  if p_kind is null or p_kind not in ('draft','tier_list','combo','build','macro')
    or p_reason is null or p_reason not in ('spam','abuse','hate','misleading','other')
    or char_length(coalesce(p_detail,'')) > 500 then
    raise exception 'INVALID_REPORT';
  end if;

  if p_kind='draft' then
    select owner_id into v_owner from public.community_drafts where id=p_content_id and hidden=false;
  elsif p_kind='tier_list' then
    select owner_id into v_owner from public.community_tier_lists where id=p_content_id and hidden=false;
  elsif p_kind='combo' then
    select owner_id into v_owner from public.user_combos where id=p_content_id and is_public=true and hidden=false and is_featured=false;
  elsif p_kind='build' then
    select owner_id into v_owner from public.user_builds where id=p_content_id and is_public=true and hidden=false;
  else
    select owner_id into v_owner from public.community_macros where id=p_content_id and visibility='public';
  end if;

  v_exists := found;
  if not v_exists or v_owner=v_uid then raise exception 'NOT_REPORTABLE'; end if;
  if (select count(*) from public.community_content_reports r where r.reporter_id=v_uid and r.created_at>now()-interval '24 hours') >= 5 then
    raise exception 'RATE_LIMITED';
  end if;

  insert into public.community_content_reports(content_kind,content_id,reporter_id,reason,detail)
  values(p_kind,p_content_id,v_uid,p_reason,nullif(btrim(coalesce(p_detail,'')),''))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'ALREADY_REPORTED';
end $$;

revoke all on function public.submit_community_content_report(text,uuid,text,text) from public;
grant execute on function public.submit_community_content_report(text,uuid,text,text) to authenticated;

create or replace function public.admin_list_community_content_reports(
  p_status text default 'new',
  p_limit integer default 100
)
returns table(
  id uuid,
  content_kind text,
  content_id uuid,
  content_title text,
  owner_id uuid,
  reason text,
  detail text,
  status text,
  created_at timestamptz,
  reporter_name text
)
language plpgsql
security definer
set search_path=''
as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return query
  select
    r.id,
    r.content_kind,
    r.content_id,
    coalesce(
      case r.content_kind
        when 'draft' then (select d.title from public.community_drafts d where d.id=r.content_id)
        when 'tier_list' then (select t.title from public.community_tier_lists t where t.id=r.content_id)
        when 'combo' then (select c.name from public.user_combos c where c.id=r.content_id)
        when 'build' then (select b.name from public.user_builds b where b.id=r.content_id)
        when 'macro' then (select m.title from public.community_macros m where m.id=r.content_id)
      end,
      '[เนื้อหาถูกลบ]'
    ),
    case r.content_kind
      when 'draft' then (select d.owner_id from public.community_drafts d where d.id=r.content_id)
      when 'tier_list' then (select t.owner_id from public.community_tier_lists t where t.id=r.content_id)
      when 'combo' then (select c.owner_id from public.user_combos c where c.id=r.content_id)
      when 'build' then (select b.owner_id from public.user_builds b where b.id=r.content_id)
      when 'macro' then (select m.owner_id from public.community_macros m where m.id=r.content_id)
    end,
    r.reason,
    r.detail,
    r.status,
    r.created_at,
    coalesce((select p.display_name from public.profiles p where p.id=r.reporter_id),'ผู้ใช้')
  from public.community_content_reports r
  where p_status='all' or r.status=p_status
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit,100),1),100);
end $$;

revoke all on function public.admin_list_community_content_reports(text,integer) from public;
grant execute on function public.admin_list_community_content_reports(text,integer) to authenticated;


-- Allow the existing batched public-author RPC to return creators whose only public content is a Macro.
create or replace function public.get_public_authors(p_ids uuid[])
returns table (
  id uuid, handle text, display_name text, avatar_url text,
  verified_category text, verified_rank text, rank_code text, is_supporter boolean
)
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
      or exists (select 1 from public.community_macros m where m.owner_id = p.id and m.visibility = 'public')
    )
  limit 100
$fn$;
revoke all on function public.get_public_authors(uuid[]) from public;
grant execute on function public.get_public_authors(uuid[]) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
