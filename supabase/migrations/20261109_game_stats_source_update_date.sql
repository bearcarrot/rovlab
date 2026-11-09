-- Persist the game's own rank-data update date separately for all/high buckets.
-- This is source metadata, not the time when an admin imported the file.
alter table public.patches
  add column if not exists game_updated_at_all date,
  add column if not exists game_updated_at_high date;

-- Keep the existing rank import RPC unchanged; wrap it so stats and source date
-- are written atomically in one request/transaction.
create or replace function public.admin_import_rank_list_with_game_date(
  p_patch uuid,
  p_rank text,
  p_rows jsonb,
  p_counters boolean,
  p_game_updated_at date
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'ต้องเป็นแอดมินเท่านั้น';
  end if;

  if p_rank not in ('all', 'high') then
    raise exception 'rank ไม่ถูกต้อง: %', p_rank;
  end if;

  result := public.admin_import_rank_list(p_patch, p_rank, p_rows, p_counters);

  -- A missing source date must not erase a previously known date.
  if p_game_updated_at is not null then
    update public.patches
    set game_updated_at_all = case when p_rank = 'all' then p_game_updated_at else game_updated_at_all end,
        game_updated_at_high = case when p_rank = 'high' then p_game_updated_at else game_updated_at_high end
    where id = p_patch;
  end if;

  return result;
end;
$function$;

revoke all on function public.admin_import_rank_list_with_game_date(uuid, text, jsonb, boolean, date) from public;
revoke all on function public.admin_import_rank_list_with_game_date(uuid, text, jsonb, boolean, date) from anon;
grant execute on function public.admin_import_rank_list_with_game_date(uuid, text, jsonb, boolean, date) to authenticated;
