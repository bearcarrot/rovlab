-- Prevent exact duplicate public Community Combos without blocking distinct strategies.
-- Matching requires the same complete hero set AND the same non-empty note
-- (whitespace/case normalized), or the same name when both notes are empty.
-- Different strategies using the same heroes remain allowed.
-- Existing rows are preserved; no user content is merged or deleted.

create or replace function public.combo_hero_ids_key(p_ids uuid[])
returns uuid[]
language sql
immutable
set search_path = ''
as $fn$
  select array_agg(hero_id order by hero_id)
  from unnest(p_ids) as hero_id;
$fn$;

-- Supporting (non-unique) index: existing duplicate rows prevent a unique index.
create index if not exists user_combos_public_hero_key_idx
  on public.user_combos (public.combo_hero_ids_key(hero_ids))
  where is_public and not hidden;

create or replace function public.trg_user_combos_duplicate_guard()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  v_should_check boolean := false;
  v_key uuid[];
  v_existing_name text;
  v_new_note text;
  v_new_name text;
begin
  if tg_op = 'INSERT' then
    v_should_check := true;
  else
    v_should_check :=
      new.hero_ids is distinct from old.hero_ids
      or new.name is distinct from old.name
      or new.note is distinct from old.note
      or (new.is_public and not new.hidden and (not old.is_public or old.hidden));
  end if;

  if not v_should_check or not new.is_public or new.hidden then
    return new;
  end if;

  v_key := public.combo_hero_ids_key(new.hero_ids);
  v_new_note := lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(new.note, '')), '\s+', ' ', 'g'));
  v_new_name := lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(new.name, '')), '\s+', ' ', 'g'));

  -- Serialize saves for the same complete hero set to prevent race conditions.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_key::text, 0)
  );

  select c.name
    into v_existing_name
  from public.user_combos c
  where c.id is distinct from new.id
    and c.is_public
    and not c.hidden
    and public.combo_hero_ids_key(c.hero_ids) = v_key
    and (
      (
        v_new_note <> ''
        and lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(c.note, '')), '\s+', ' ', 'g')) = v_new_note
      )
      or (
        v_new_note = ''
        and lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(c.note, '')), '\s+', ' ', 'g')) = ''
        and lower(pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(c.name, '')), '\s+', ' ', 'g')) = v_new_name
      )
    )
  limit 1;

  if found then
    raise exception using
      message = pg_catalog.format('คอมโบนี้มีอยู่แล้ว: %s', v_existing_name),
      detail = 'DUPLICATE_COMBO',
      errcode = 'P0001';
  end if;

  return new;
end
$fn$;

drop trigger if exists user_combos_z_duplicate_guard on public.user_combos;
create trigger user_combos_z_duplicate_guard
  before insert or update on public.user_combos
  for each row execute function public.trg_user_combos_duplicate_guard();
