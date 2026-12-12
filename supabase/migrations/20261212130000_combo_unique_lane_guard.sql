-- Reject Combo hero sets that cannot be assigned to distinct lanes.
-- Flex heroes retain all their supported lanes; unknown lane metadata is not treated as a collision.
-- The check runs in the existing write trigger, covering normal users and admins without a new request path.
CREATE OR REPLACE FUNCTION public.combo_hero_lanes_ok(p_ids uuid[])
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $fn$
  WITH RECURSIVE selected AS (
    SELECT
      u.idx::integer AS idx,
      CASE
        WHEN coalesce(cardinality(h.lanes), 0) > 0 THEN h.lanes
        WHEN h.lane IS NOT NULL THEN ARRAY[h.lane]
        ELSE ARRAY[]::text[]
      END AS lanes
    FROM unnest(p_ids) WITH ORDINALITY AS u(id, idx)
    JOIN public.heroes AS h ON h.id = u.id
  ),
  walk(i, used_lanes) AS (
    SELECT 0, ARRAY[]::text[]
    UNION ALL
    SELECT w.i + 1, w.used_lanes || lane_option.lane
    FROM walk AS w
    JOIN selected AS s ON s.idx = w.i + 1
    CROSS JOIN LATERAL unnest(s.lanes) AS lane_option(lane)
    WHERE w.i < cardinality(p_ids)
      AND lane_option.lane IS NOT NULL
      AND NOT (lane_option.lane = ANY(w.used_lanes))
  )
  SELECT
    (SELECT count(*) FROM selected) <> cardinality(p_ids)
    OR EXISTS (SELECT 1 FROM selected WHERE cardinality(lanes) = 0)
    OR EXISTS (SELECT 1 FROM walk WHERE i = cardinality(p_ids));
$fn$;

CREATE OR REPLACE FUNCTION public.trg_user_combos_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  IF NEW.owner_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.owner_id AND p.account_status = 'suspended'
  ) THEN
    RAISE EXCEPTION USING
      message = 'บัญชีของคุณถูกระงับ ไม่สามารถสร้างหรือแก้ไข Combo ได้',
      detail = 'ACCOUNT_SUSPENDED',
      errcode = 'P0001';
  END IF;

  NEW.name := btrim(NEW.name);
  NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');
  IF cardinality(public.profanity_matches(NEW.name || ' ' || coalesce(NEW.note, ''))) > 0 THEN
    RAISE EXCEPTION USING
      message = 'ชื่อหรือโน้ตมีคำที่ไม่เหมาะสม กรุณาแก้ไขก่อนบันทึก',
      detail = 'PROFANITY_BLOCKED',
      errcode = 'P0001';
  END IF;

  IF (SELECT count(*) FROM public.heroes h WHERE h.id = ANY (NEW.hero_ids)) <> cardinality(NEW.hero_ids) THEN
    RAISE EXCEPTION USING
      message = 'ไม่พบฮีโร่ที่เลือก',
      detail = 'INVALID_HEROES',
      errcode = 'P0001';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NOT public.combo_hero_lanes_ok(NEW.hero_ids) THEN
      RAISE EXCEPTION USING
        message = 'ฮีโร่ใน Combo ต้องสามารถแบ่งเลนได้โดยไม่ซ้ำกัน',
        detail = 'INVALID_LANES',
        errcode = 'P0001';
    END IF;

    IF NEW.owner_id IS NOT NULL AND (SELECT count(*) FROM public.user_combos c WHERE c.owner_id = NEW.owner_id) >= 30 THEN
      RAISE EXCEPTION USING
        message = 'สร้าง Combo ได้สูงสุด 30 รายการ ลบรายการเก่าก่อน',
        detail = 'COMBO_LIMIT',
        errcode = 'P0001';
    END IF;

    IF (NEW.hidden OR NEW.is_featured) AND NOT (SELECT public.is_admin()) THEN
      NEW.hidden := false;
      NEW.is_featured := false;
    END IF;
  ELSE
    IF NEW.hero_ids IS DISTINCT FROM OLD.hero_ids AND NOT public.combo_hero_lanes_ok(NEW.hero_ids) THEN
      RAISE EXCEPTION USING
        message = 'ฮีโร่ใน Combo ต้องสามารถแบ่งเลนได้โดยไม่ซ้ำกัน',
        detail = 'INVALID_LANES',
        errcode = 'P0001';
    END IF;

    IF (NEW.hidden IS DISTINCT FROM OLD.hidden OR NEW.is_featured IS DISTINCT FROM OLD.is_featured)
      AND NOT (SELECT public.is_admin()) THEN
      RAISE EXCEPTION USING
        message = 'ไม่มีสิทธิ์เปลี่ยนสถานะนี้',
        detail = 'FORBIDDEN',
        errcode = 'P0001';
    END IF;
  END IF;

  IF NEW.is_public AND (TG_OP = 'INSERT' OR NOT OLD.is_public) THEN
    NEW.published_at := now();
  ELSIF NOT NEW.is_public THEN
    NEW.published_at := NULL;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END
$fn$;
