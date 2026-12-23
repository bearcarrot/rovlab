-- 1.8.5 security hardening
-- Prevent callers from lowering the minimum cohort size used by hero item statistics.
-- Also remove the anonymous grant from an admin-only moderation RPC.

CREATE OR REPLACE FUNCTION public.hero_item_stats(
  p_hero uuid,
  p_from date DEFAULT NULL::date,
  p_to date DEFAULT NULL::date,
  p_patch uuid DEFAULT NULL::uuid,
  p_min_users integer DEFAULT 5
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  WITH obs AS (
    SELECT o.id, m.user_id,
           ((o.team = m.my_team) = (m.result = 'victory')) AS won,
           ARRAY[o.slot1, o.slot2, o.slot3, o.slot4, o.slot5, o.slot6] AS slots
      FROM public.match_item_obs o
      JOIN public.match_results m ON m.id = o.match_id
     WHERE o.hero_id = p_hero
       AND m.share_items
       AND o.slot1 IS NOT NULL AND o.slot2 IS NOT NULL AND o.slot3 IS NOT NULL
       AND o.slot4 IS NOT NULL AND o.slot5 IS NOT NULL AND o.slot6 IS NOT NULL
       AND (p_from IS NULL OR m.played_at >= p_from)
       AND (p_to IS NULL OR m.played_at < p_to + 1)
       AND (p_patch IS NULL OR o.patch_id = p_patch)
  ),
  tot AS (
    SELECT count(*)::int AS n,
           count(DISTINCT user_id)::int AS users,
           count(*) FILTER (WHERE won)::int AS wins
      FROM obs
  ),
  slots AS (
    SELECT o.id, o.won, u.item_id, u.pos
      FROM obs o
      CROSS JOIN LATERAL unnest(o.slots) WITH ORDINALITY AS u(item_id, pos)
  ),
  per_item AS (
    SELECT item_id,
           count(DISTINCT id)::int AS matches,
           count(DISTINCT id) FILTER (WHERE won)::int AS wins
      FROM slots
     GROUP BY item_id
  ),
  per_slot AS (
    SELECT item_id, jsonb_object_agg(pos::text, n) AS dist
      FROM (
        SELECT item_id, pos, count(*)::int AS n
          FROM slots
         GROUP BY item_id, pos
      ) x
     GROUP BY item_id
  )
  SELECT CASE
    -- p_min_users is a presentation hint, never an authorization/privacy override.
    -- The cohort must contain at least five distinct players in every case.
    WHEN t.users < greatest(coalesce(p_min_users, 5), 5) THEN
      jsonb_build_object('eligible', t.n, 'users', t.users, 'suppressed', true, 'items', '[]'::jsonb)
    ELSE
      jsonb_build_object(
        'eligible', t.n,
        'users', t.users,
        'wins', t.wins,
        'suppressed', false,
        'items', coalesce((
          SELECT jsonb_agg(
            jsonb_build_object(
              'item_id', p.item_id,
              'slug', i.slug,
              'matches', p.matches,
              'wins', p.wins,
              'pick_rate', round(p.matches * 100.0 / t.n, 1),
              'slots', s.dist
            )
            ORDER BY p.matches DESC
          )
            FROM per_item p
            JOIN per_slot s USING (item_id)
            JOIN public.items i ON i.id = p.item_id
        ), '[]'::jsonb)
      )
  END
    FROM tot t
$function$;

-- This RPC is admin-only. Its internal is_admin() guard remains defense in depth,
-- while the database privilege boundary no longer exposes it to anonymous callers.
REVOKE EXECUTE ON FUNCTION public.admin_update_community_content_report(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_community_content_report(uuid, text) TO authenticated;

-- Fail the migration if either security invariant is not present after applying it.
DO $migration_check$
DECLARE
  v_definition text;
  v_admin_rpc regprocedure := 'public.admin_update_community_content_report(uuid,text)'::regprocedure;
BEGIN
  SELECT pg_get_functiondef('public.hero_item_stats(uuid,date,date,uuid,integer)'::regprocedure)
    INTO v_definition;

  IF position('greatest(COALESCE(p_min_users, 5), 5)' IN upper(v_definition)) = 0
     AND position('greatest(coalesce(p_min_users, 5), 5)' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'hero_item_stats privacy threshold is not clamped to five';
  END IF;

  IF has_function_privilege('anon', v_admin_rpc, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute admin_update_community_content_report';
  END IF;

  IF NOT has_function_privilege('authenticated', v_admin_rpc, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must retain admin_update_community_content_report access';
  END IF;
END
$migration_check$;
