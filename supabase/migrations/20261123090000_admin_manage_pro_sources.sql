-- Admin-managed edit/delete for imported Pro tournament sources.
-- Source rows and their hero_stats bucket are changed in one transaction; no cascading FK is assumed.

create or replace function public.admin_manage_pro_source_v1(
  p_action text,
  p_source_key text,
  p_display_name text default null,
  p_liquipedia_page text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_source public.pro_sources%rowtype;
  v_new_key text;
  v_old_rank_tier text;
  v_new_rank_tier text;
  v_stats integer := 0;
begin
  if not public.is_admin() then
    raise exception using message = 'ต้องเป็นแอดมินเท่านั้น', errcode = '42501';
  end if;

  if p_action not in ('update', 'delete') or p_source_key is null or btrim(p_source_key) = '' then
    raise exception 'คำสั่งหรือ source key ไม่ถูกต้อง';
  end if;

  select * into v_source
  from public.pro_sources
  where source_key = p_source_key
  for update;

  if not found then
    raise exception 'ไม่พบรายการแข่งขันนี้';
  end if;

  if p_action = 'delete' then
    delete from public.hero_stats
    where source_key = p_source_key;
    get diagnostics v_stats = row_count;

    delete from public.pro_sources
    where source_key = p_source_key;

    return jsonb_build_object(
      'action', 'delete',
      'source_key', p_source_key,
      'deleted_stats', v_stats
    );
  end if;

  v_new_key := p_liquipedia_page;
  if p_display_name is null
     or char_length(btrim(p_display_name)) not between 1 and 80
     or v_new_key is null
     or v_new_key !~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*/Statistics$' then
    raise exception 'ชื่อหรือ URL รายการแข่งขันไม่ถูกต้อง';
  end if;

  if exists (
    select 1 from public.pro_sources
    where source_key = v_new_key and source_key <> p_source_key
  ) or exists (
    select 1 from public.pro_sources
    where liquipedia_page = v_new_key and source_key <> p_source_key
  ) then
    raise exception 'มีรายการแข่งขันหรือ URL นี้อยู่แล้ว';
  end if;

  v_old_rank_tier := case
    when p_source_key = 'RoV_Pro_League/2026/Winter/Statistics' then 'pro'
    else 'pro:' || p_source_key
  end;
  v_new_rank_tier := case
    when v_new_key = 'RoV_Pro_League/2026/Winter/Statistics' then 'pro'
    else 'pro:' || v_new_key
  end;

  if v_new_key <> p_source_key then
    update public.hero_stats
    set source_key = v_new_key,
        rank_tier = v_new_rank_tier
    where source_key = p_source_key;
    get diagnostics v_stats = row_count;
  end if;

  update public.pro_sources
  set source_key = v_new_key,
      display_name = btrim(p_display_name),
      liquipedia_page = v_new_key,
      updated_at = now()
  where source_key = p_source_key;

  return jsonb_build_object(
    'action', 'update',
    'old_source_key', p_source_key,
    'source_key', v_new_key,
    'updated_stats', v_stats
  );
end;
$function$;

revoke all on function public.admin_manage_pro_source_v1(text, text, text, text) from public, anon;
grant execute on function public.admin_manage_pro_source_v1(text, text, text, text) to authenticated;
