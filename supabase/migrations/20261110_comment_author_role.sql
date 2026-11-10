-- Expose the comment author's actual system role while preserving the current
-- verified creator/rank fields and moderator visibility behavior.
drop function if exists public.list_comments(text, uuid, text, integer, integer, uuid);

create function public.list_comments(
  p_hero_slug text, p_parent_id uuid default null, p_sort text default 'top',
  p_limit int default 20, p_offset int default 0, p_only_id uuid default null
) returns table (
  id uuid, parent_id uuid, user_id uuid, author_name text, handle text, avatar_url text, is_admin boolean,
  author_role text,
  reply_to_name text, reply_to_handle text, body text, created_at timestamptz, edited_at timestamptz,
  pinned boolean, hidden boolean, like_count int, dislike_count int, reply_count int, emoji_counts jsonb,
  my_value smallint, my_emojis text[], verified_category text, rank_code text
) language sql stable security definer set search_path = '' as $$
  select c.id, c.parent_id, c.user_id, p.display_name, p.handle, p.avatar_url,
         exists (
           select 1 from public.admin_users existing_role
           where existing_role.user_id = c.user_id
             and existing_role.role in ('admin', 'super_admin')
         ),
         coalesce(a.role, 'member'),
         rp.display_name, rp.handle, c.body, c.created_at, c.edited_at, c.pinned, c.hidden,
         c.like_count, c.dislike_count, c.reply_count, c.emoji_counts,
         (select r.value from public.comment_reactions r where r.comment_id = c.id and r.user_id = auth.uid()),
         coalesce((select array_agg(e.emoji) from public.comment_emojis e where e.comment_id = c.id and e.user_id = auth.uid()), '{}'::text[]),
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.comments c
  join public.profiles p on p.id = c.user_id
  left join public.admin_users a on a.user_id = c.user_id
  left join public.profiles rp on rp.id = c.reply_to_user_id
  where c.hero_slug = p_hero_slug
    and (
      (p_only_id is not null and c.id = p_only_id)
      or (p_only_id is null and ((p_parent_id is null and c.parent_id is null) or c.parent_id = p_parent_id))
    )
    and (c.hidden = false or c.user_id = auth.uid() or public.is_moderator())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.user_id)
  order by
    (c.pinned and p_parent_id is null) desc,
    case when p_parent_id is null and p_sort = 'top' then (c.like_count - c.dislike_count) end desc nulls last,
    case when p_parent_id is not null then c.created_at end asc nulls last,
    c.created_at desc
  limit least(greatest(p_limit, 1), 101) offset greatest(p_offset, 0)
$$;

grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to anon, authenticated;
