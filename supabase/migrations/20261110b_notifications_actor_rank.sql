-- Add the actor's active verified rank and profile rank to notification rows.
-- Separate migration because the avatar RPC migration may already be applied in production.
-- Replaces the existing RPC while preserving its avatar and verified creator fields.

drop function if exists public.list_notifications(integer);
create function public.list_notifications(p_limit integer default 50)
returns table(
  id uuid,
  type text,
  actor_id uuid,
  actor_name text,
  actor_handle text,
  comment_id uuid,
  hero_slug text,
  created_at timestamptz,
  read_at timestamptz,
  actor_verified_category text,
  actor_avatar_url text,
  actor_verified_rank text,
  actor_rank_code text
)
language sql stable security definer set search_path to '' as $function$
  select
    n.id,
    n.type,
    n.actor_id,
    p.display_name,
    p.handle,
    n.comment_id,
    n.hero_slug,
    n.created_at,
    n.read_at,
    p.verified_category,
    p.avatar_url,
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
