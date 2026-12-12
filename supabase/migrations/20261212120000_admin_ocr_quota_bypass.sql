-- Let trusted admins use Game Analysis without the per-user daily image quota.
-- Keep the existing global request cap: Gemini usage remains bounded for everyone.
-- Like Coach AI, role lookup happens inside the existing SECURITY DEFINER RPC (no extra Edge Function request).
CREATE OR REPLACE FUNCTION public.consume_ocr_quota(
  p_user uuid,
  p_user_limit integer,
  p_global_limit integer,
  p_cooldown_seconds integer,
  p_images integer default 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_day date := (now() at time zone 'America/Los_Angeles')::date;
  v_resets timestamptz := ((v_day + 1)::timestamp) at time zone 'America/Los_Angeles';
  v_n integer := greatest(coalesce(p_images, 1), 1);
  v_is_admin boolean := false;
  v_last timestamptz;
  v_u integer;
  v_g integer;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users AS a
    WHERE a.user_id = p_user
      AND a.role IN ('admin', 'super_admin')
  ) INTO v_is_admin;

  IF NOT v_is_admin THEN
    IF v_n > p_user_limit THEN
      RETURN jsonb_build_object('status', 'user_limit', 'resets_at', v_resets);
    END IF;

    SELECT last_at INTO v_last
    FROM public.ocr_usage
    WHERE user_id = p_user AND day = v_day;

    IF v_last IS NOT NULL AND now() - v_last < make_interval(secs => p_cooldown_seconds) THEN
      RETURN jsonb_build_object('status', 'cooldown', 'resets_at', v_resets);
    END IF;

    INSERT INTO public.ocr_usage AS u (user_id, day, n, last_at)
    VALUES (p_user, v_day, v_n, now())
    ON CONFLICT (user_id, day)
    DO UPDATE SET n = u.n + v_n, last_at = now()
    WHERE u.n + v_n <= p_user_limit
    RETURNING u.n INTO v_u;

    IF v_u IS NULL THEN
      RETURN jsonb_build_object('status', 'user_limit', 'resets_at', v_resets);
    END IF;
  END IF;

  -- Admins bypass only personal quota/cooldown. The system-wide Gemini request cap still applies.
  INSERT INTO public.ocr_usage_global AS g (day, n)
  VALUES (v_day, 1)
  ON CONFLICT (day)
  DO UPDATE SET n = g.n + 1
  WHERE g.n < p_global_limit
  RETURNING g.n INTO v_g;

  IF v_g IS NULL THEN
    IF NOT v_is_admin THEN
      UPDATE public.ocr_usage
      SET n = n - v_n
      WHERE user_id = p_user AND day = v_day;
    END IF;
    RETURN jsonb_build_object('status', 'global_limit', 'resets_at', v_resets);
  END IF;

  IF random() < 0.02 THEN
    DELETE FROM public.ocr_usage WHERE day < v_day - 7;
    DELETE FROM public.ocr_usage_global WHERE day < v_day - 7;
  END IF;

  RETURN jsonb_build_object(
    'status', 'ok',
    'resets_at', v_resets,
    'user_remaining', CASE WHEN v_is_admin THEN NULL ELSE p_user_limit - v_u END,
    'user_unlimited', v_is_admin
  );
END;
$$;
