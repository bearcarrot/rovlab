-- Security hardening for privileged database functions.
-- Safe to apply after reviewing the live function inventory:
-- 1) Trigger functions are not RPC endpoints and must not be executable by API roles.
-- 2) SECURITY DEFINER functions that previously used search_path=public already
--    schema-qualify their referenced objects; pin their search_path to empty.

DO $security_hardening$
DECLARE
  fn record;
BEGIN
  -- Keep regprocedure output schema-qualified in generated GRANT statements.
  PERFORM pg_catalog.set_config('search_path', 'pg_catalog', true);

  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND EXISTS (
        SELECT 1
        FROM pg_trigger AS t
        WHERE t.tgfoid = p.oid
          AND NOT t.tgisinternal
      )
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role',
      fn.signature
    );
  END LOOP;

  FOR fn IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND EXISTS (
        SELECT 1
        FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) AS setting
        WHERE setting = 'search_path=public'
      )
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %s SET search_path = %L',
      fn.signature,
      ''
    );
  END LOOP;
END
$security_hardening$;
