-- Show each user's selected rank and active verified rank in the existing paginated Admin > Users RPC.
-- Additive/read-only: no new queries from the client, no per-user lookups, no writes or tracking events.
drop function if exists public.admin_list_users(text, text, integer, integer, text, text, text, text);

create function public.admin_list_users(
  p_q text default null, p_filter text default 'all', p_limit integer default 20, p_offset integer default 0,
  p_role text default null, p_verified text default null, p_status text default null,
  p_sort text default 'newest')
returns table(
  id uuid, display_name text, handle text, avatar_url text, email text, created_at timestamptz,
  last_sign_in_at timestamptz, is_admin boolean, last_active_at timestamptz, draft_count bigint,
  tier_list_count bigint, comment_count bigint, report_count bigint, total_count bigint,
  role text, verified_category text, account_status text, combo_count bigint, build_count bigint,
  rank_code text, verified_rank text, verified_rank_expires_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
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
$$;

revoke all on function public.admin_list_users(text, text, integer, integer, text, text, text, text) from public, anon;
grant execute on function public.admin_list_users(text, text, integer, integer, text, text, text, text) to authenticated;
