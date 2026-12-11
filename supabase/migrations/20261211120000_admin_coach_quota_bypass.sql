-- Let trusted admin roles exercise Coach AI without consuming the 20/day user quota.
-- Role lookup happens inside the existing SECURITY DEFINER RPC to avoid an extra
-- round-trip from the Edge Function for every request.
CREATE OR REPLACE FUNCTION public.consume_ai_quota(p_user uuid, p_limit integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v integer;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.admin_users AS a
    WHERE a.user_id = p_user
      AND a.role IN ('admin', 'super_admin')
  ) THEN
    RETURN true;
  END IF;

  INSERT INTO public.ai_coach_usage AS u (user_id, day, n)
  VALUES (p_user, (now() AT TIME ZONE 'utc')::date, 1)
  ON CONFLICT (user_id, day)
  DO UPDATE SET n = u.n + 1
  WHERE u.n < p_limit
  RETURNING u.n INTO v;

  IF random() < 0.02 THEN
    DELETE FROM public.ai_coach_usage
    WHERE day < (now() AT TIME ZONE 'utc')::date - 14;
  END IF;

  RETURN v IS NOT NULL;
END;
$function$;
