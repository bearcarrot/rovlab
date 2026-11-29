-- Admin menu badge counts in ONE request (Sidebar / MobileDrawer "แอดมิน" badge + AdminHub tab badges).
-- Replaces the separate admin_contact_counts / admin_list_rank_requests / admin_coach_feedback_counts calls the menu
-- and AdminHub made for their badges. Read-only, admin-only. Each count mirrors what the admin page already shows:
--   contact           = admin_contact_counts().new                         (contact_messages, status = 'new')
--   verified_rank     = admin_list_rank_requests('pending') total_count     (joined to profiles, like the list)
--   coach             = admin_coach_feedback_counts().new_reports          (dislikes still 'new')
--   community_reports = admin_list_community_content_reports('new')        (status = 'new'; that list caps at 100 rows)
-- Every count is served by an existing (status, created_at) index on its table.
-- Additive: one new function, nothing else changes.
-- Rollback: drop function public.admin_menu_counts();

create or replace function public.admin_menu_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
begin
  if not public.is_admin() then
    raise exception using message = 'คุณไม่มีสิทธิ์ทำรายการนี้', detail = 'FORBIDDEN', errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'contact', (select count(*) from public.contact_messages where status = 'new'),
    'verified_rank', (select count(*) from public.rank_verification_requests q join public.profiles p on p.id = q.user_id where q.status = 'pending'),
    'coach', (select count(*) from public.coach_feedback where rating = 'dislike' and status = 'new'),
    'community_reports', (select count(*) from public.community_content_reports where status = 'new')
  );
end $fn$;

revoke all on function public.admin_menu_counts() from public, anon;
grant execute on function public.admin_menu_counts() to authenticated, service_role;

notify pgrst, 'reload schema';
