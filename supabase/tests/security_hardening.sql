-- Run after applying the matching security hardening migration.
-- These assertions intentionally preserve tables with RLS enabled and no policy:
-- they remain inaccessible to API roles unless a privileged function is used.

DO $security_hardening_test$
DECLARE
  exposed_trigger text;
  unsafe_definer text;
  rls_disabled text;
BEGIN
  SELECT string_agg(p.oid::regprocedure::text, ', ')
    INTO exposed_trigger
  FROM pg_proc AS p
  JOIN pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND EXISTS (
      SELECT 1 FROM pg_trigger AS t
      WHERE t.tgfoid = p.oid AND NOT t.tgisinternal
    )
    AND (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
      OR has_function_privilege('service_role', p.oid, 'EXECUTE')
    );

  IF exposed_trigger IS NOT NULL THEN
    RAISE EXCEPTION 'Trigger functions still callable by API roles: %', exposed_trigger;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ')
    INTO unsafe_definer
  FROM pg_proc AS p
  JOIN pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prosecdef
    AND (
      p.proconfig IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM unnest(p.proconfig) AS setting
        WHERE setting LIKE 'search_path=%'
      )
      OR EXISTS (
        SELECT 1 FROM unnest(p.proconfig) AS setting
        WHERE setting = 'search_path=public'
      )
    );

  IF unsafe_definer IS NOT NULL THEN
    RAISE EXCEPTION 'SECURITY DEFINER functions need a pinned safe search_path: %', unsafe_definer;
  END IF;

  SELECT string_agg(format('%I.%I', t.schemaname, t.tablename), ', ')
    INTO rls_disabled
  FROM pg_tables AS t
  JOIN pg_class AS c
    ON c.oid = format('%I.%I', t.schemaname, t.tablename)::regclass
  WHERE t.schemaname = 'public'
    AND NOT c.relrowsecurity;

  IF rls_disabled IS NOT NULL THEN
    RAISE EXCEPTION 'Public tables without RLS: %', rls_disabled;
  END IF;
END
$security_hardening_test$;
