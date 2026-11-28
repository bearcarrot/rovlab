-- Audit 2026-11-28 Priority 1. Applied to production 2026-11-28 (version 20261128003217).
-- 1) Over-broad table privileges. RLS does not apply to TRUNCATE, so these grants are the only gate for it.
revoke truncate, trigger, references on public.match_results, public.hero_phase_points, public.pro_sources, public.rank_assets
  from anon, authenticated;
-- anon never writes these catalogs (admin writes go through authenticated + admin policies / RPCs).
revoke insert, update, delete on public.hero_phase_points, public.pro_sources, public.rank_assets from anon;

-- 2) Build child tables: state the visibility rule explicitly instead of relying on user_builds' RLS inside EXISTS.
--    Read = public and not hidden, or owner, or admin. Write = owner only (unchanged).
do $$
declare t text;
begin
  foreach t in array array['user_build_items','user_build_runes','user_build_enchantments'] loop
    execute format('drop policy if exists "read visible %1$s" on public.%1$I', t);
    execute format($p$create policy "read visible %1$s" on public.%1$I for select to public using (
      exists (select 1 from public.user_builds b
              where b.id = %1$I.build_id
                and ((b.is_public and not b.hidden) or b.owner_id = (select auth.uid()) or (select public.is_admin()))))$p$, t);
  end loop;
end $$;

-- Rollback: grant truncate, trigger, references back only if something depends on them (nothing in the app does);
-- the previous read policies were: exists (select 1 from public.user_builds b where b.id = <table>.build_id).
