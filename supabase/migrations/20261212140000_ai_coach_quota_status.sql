-- Return the consumed Coach AI quota in the same atomic RPC call.
-- This avoids a second read just to show the remaining daily allowance.
-- Admin/super_admin remain exempt from the personal limit; provider limits still apply.
DROP FUNCTION IF EXISTS public.consume_ai_quota(uuid, integer);

CREATE FUNCTION public.consume_ai_quota(p_user uuid, p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v integer;
  v_day date := (now() AT TIME ZONE 'utc')::date;
  v_resets timestamptz := ((v_day + 1)::timestamp AT TIME ZONE 'utc');
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.admin_users AS a
    WHERE a.user_id = p_user
      AND a.role IN ('admin', 'super_admin')
  ) THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'remaining', NULL,
      'unlimited', true,
      'resets_at', v_resets
    );
  END IF;

  INSERT INTO public.ai_coach_usage AS u (user_id, day, n)
  VALUES (p_user, v_day, 1)
  ON CONFLICT (user_id, day)
  DO UPDATE SET n = u.n + 1
  WHERE u.n < p_limit
  RETURNING u.n INTO v;

  IF random() < 0.02 THEN
    DELETE FROM public.ai_coach_usage WHERE day < v_day - 14;
  END IF;

  IF v IS NULL THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'unlimited', false,
      'resets_at', v_resets
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'remaining', greatest(0, p_limit - v),
    'unlimited', false,
    'resets_at', v_resets
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_quota(uuid, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_quota(uuid, integer) TO service_role;
