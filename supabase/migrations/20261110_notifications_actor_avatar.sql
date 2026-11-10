-- Notifications: return the actor's avatar so the list can show real profile pictures.
-- NOT applied automatically: review, then run via `supabase db push` or the SQL editor.
-- Based on the latest repo definition (20261010c_suspension_publish_moderator_audit.sql).
-- actor_avatar_url is appended as the LAST column (consumers read by name). The client tolerates the
-- column being absent (falls back to the initial letter), so the frontend can ship before or after this.
-- Exposure is the same as list_comments / following_feed, which already return profiles.avatar_url.

drop function if exists public.list_notifications(integer);
create function public.list_notifications(p_limit integer default 50)
returns table(id uuid, type text, actor_id uuid, actor_name text, actor_handle text, comment_id uuid, hero_slug text,
  created_at timestamptz, read_at timestamptz, actor_verified_category text, actor_avatar_url text, actor_verified_rank text, actor_rank_code text)
language sql stable security definer set search_path to '' as $function$
  select n.id, n.type, n.actor_id, p.display_name, p.handle, n.comment_id, n.hero_slug, n.created_at, n.read_at,
         p.verified_category, p.avatar_url,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         p.rank_code
  from public.notifications n
  join public.profiles p on p.id = n.actor_id
  where n.user_id = auth.uid()
  order by n.created_at desc
  limit least(greatest(p_limit, 1), 100)
$function$;
revoke all on function public.list_notifications(integer) from public, anon;
grant execute on function public.list_notifications(integer) to authenticated;
