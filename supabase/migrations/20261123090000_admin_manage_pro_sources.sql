-- Admin-managed edit/delete for imported Pro tournament sources.
-- Source rows and their hero_stats bucket are changed in one transaction; no cascading FK is assumed.

-- Extend the existing Admin audit action allowlist for source management.
alter table public.admin_audit_log
  drop constraint if exists admin_audit_log_action_check;

alter table public.admin_audit_log
  add constraint admin_audit_log_action_check check (
    action = any (array[
      'grant_admin', 'revoke_admin', 'remove_avatar', 'clear_bio', 'clear_game_name',
      'clear_contacts', 'hide_comments', 'unhide_comments', 'set_role',
      'grant_verification', 'update_verification', 'revoke_verification',
      'suspend_account', 'reinstate_account', 'pin_comment', 'unpin_comment',
      'hide_comment', 'unhide_comment', 'hide_community_draft', 'unhide_community_draft',
      'delete_community_draft', 'hide_tier_list', 'unhide_tier_list', 'delete_tier_list',
      'manage_pro_source'
    ]::text[])
  );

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
  v_new_rank_tier text;
  v_stats integer := 0;
begin
  if not public.is_admin() then
    raise exception using message = 'ต้องเป็นแอดมินเท่านั้น', errcode = '42501';
  end if;

  if p_action is null or p_action not in ('update', 'delete') or p_source_key is null or btrim(p_source_key) = '' then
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

    insert into public.admin_audit_log (admin_id, action, target_user_id, meta)
    values (
      auth.uid(),
      'manage_pro_source',
      null,
      jsonb_build_object('operation', 'delete', 'source_key', p_source_key, 'deleted_stats', v_stats)
    );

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

  insert into public.admin_audit_log (admin_id, action, target_user_id, meta)
  values (
    auth.uid(),
    'manage_pro_source',
    null,
    jsonb_build_object(
      'operation', 'update',
      'old_source_key', p_source_key,
      'source_key', v_new_key,
      'display_name', btrim(p_display_name),
      'updated_stats', v_stats
    )
  );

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
