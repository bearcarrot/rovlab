-- Centralized reports for public community content. No direct client table access.
create table if not exists public.community_content_reports (
 id uuid primary key default gen_random_uuid(), content_kind text not null check(content_kind in ('draft','tier_list','combo','build')),
 content_id uuid not null, reporter_id uuid not null references auth.users(id) on delete cascade,
 reason text not null check(reason in ('spam','abuse','hate','misleading','other')), detail text check(detail is null or char_length(detail)<=500),
 status text not null default 'new' check(status in ('new','reviewed','dismissed','actioned')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(content_kind,content_id,reporter_id));
create index if not exists community_content_reports_status_created_idx on public.community_content_reports(status,created_at desc);
alter table public.community_content_reports enable row level security; revoke all on public.community_content_reports from anon,authenticated;
create or replace function public.submit_community_content_report(p_kind text,p_content_id uuid,p_reason text,p_detail text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_owner uuid; v_exists boolean:=false; v_id uuid;
begin
 if v_uid is null then raise exception 'LOGIN_REQUIRED'; end if;
 if p_kind is null or p_kind not in ('draft','tier_list','combo','build') or p_reason is null or p_reason not in ('spam','abuse','hate','misleading','other') or char_length(coalesce(p_detail,''))>500 then raise exception 'INVALID_REPORT'; end if;
 if p_kind='draft' then select owner_id into v_owner from public.community_drafts where id=p_content_id and hidden=false;
 elsif p_kind='tier_list' then select owner_id into v_owner from public.community_tier_lists where id=p_content_id and hidden=false;
 elsif p_kind='combo' then select owner_id into v_owner from public.user_combos where id=p_content_id and is_public=true and hidden=false and is_featured=false;
 else select owner_id into v_owner from public.user_builds where id=p_content_id and is_public=true and hidden=false; end if;
 v_exists:=found; if not v_exists or v_owner=v_uid then raise exception 'NOT_REPORTABLE'; end if;
 if (select count(*) from public.community_content_reports r where r.reporter_id=v_uid and r.created_at>now()-interval '24 hours')>=5 then raise exception 'RATE_LIMITED'; end if;
 insert into public.community_content_reports(content_kind,content_id,reporter_id,reason,detail) values(p_kind,p_content_id,v_uid,p_reason,nullif(btrim(coalesce(p_detail,'')),'')) returning id into v_id; return v_id;
exception when unique_violation then raise exception 'ALREADY_REPORTED'; end $$;
revoke all on function public.submit_community_content_report(text,uuid,text,text) from public; grant execute on function public.submit_community_content_report(text,uuid,text,text) to authenticated;
create or replace function public.admin_list_community_content_reports(p_status text default 'new',p_limit integer default 100)
returns table(id uuid,content_kind text,content_id uuid,content_title text,owner_id uuid,reason text,detail text,status text,created_at timestamptz,reporter_name text) language plpgsql security definer set search_path='' as $$
begin if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 return query select r.id,r.content_kind,r.content_id,
 coalesce(case r.content_kind when 'draft' then (select d.title from public.community_drafts d where d.id=r.content_id) when 'tier_list' then (select t.title from public.community_tier_lists t where t.id=r.content_id) when 'combo' then (select c.name from public.user_combos c where c.id=r.content_id) when 'build' then (select b.name from public.user_builds b where b.id=r.content_id) end,'[เนื้อหาถูกลบ]'),
 case r.content_kind when 'draft' then (select d.owner_id from public.community_drafts d where d.id=r.content_id) when 'tier_list' then (select t.owner_id from public.community_tier_lists t where t.id=r.content_id) when 'combo' then (select c.owner_id from public.user_combos c where c.id=r.content_id) when 'build' then (select b.owner_id from public.user_builds b where b.id=r.content_id) end,
 r.reason,r.detail,r.status,r.created_at,coalesce((select p.display_name from public.profiles p where p.id=r.reporter_id),'ผู้ใช้')
 from public.community_content_reports r where p_status='all' or r.status=p_status order by r.created_at desc limit least(greatest(coalesce(p_limit,100),1),100); end $$;
revoke all on function public.admin_list_community_content_reports(text,integer) from public; grant execute on function public.admin_list_community_content_reports(text,integer) to authenticated;
create or replace function public.admin_update_community_content_report(p_id uuid,p_status text) returns void language plpgsql security definer set search_path='' as $$
begin if not public.is_admin() then raise exception 'FORBIDDEN'; end if; if p_status not in ('reviewed','dismissed','actioned') then raise exception 'INVALID_STATUS'; end if;
 update public.community_content_reports set status=p_status,updated_at=now() where id=p_id; if not found then raise exception 'NOT_FOUND'; end if; end $$;
revoke all on function public.admin_update_community_content_report(uuid,text) from public; grant execute on function public.admin_update_community_content_report(uuid,text) to authenticated;
