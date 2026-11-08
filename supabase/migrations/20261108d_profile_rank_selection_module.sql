-- Self-selectable lower ranks + one shared rank field for Profile and Community.
alter table public.profiles add column if not exists rank_code text;
alter table public.profiles drop constraint if exists profiles_rank_code_fkey;
alter table public.profiles add constraint profiles_rank_code_fkey
  foreign key (rank_code) references public.rank_assets(rank_code) on update restrict on delete restrict;

-- Keep existing approved high-rank users visible through the same shared rank field.
update public.profiles set rank_code = verified_rank
where verified_rank is not null and verified_rank_expires_at > now() and rank_code is null;

-- Clients cannot write rank_code directly; only the validated RPC below can.
revoke insert (rank_code) on public.profiles from anon, authenticated;
revoke update (rank_code) on public.profiles from anon, authenticated;
create or replace function public.trg_profiles_protect_rank_code()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' and new.rank_code is not null then
      raise exception using message = 'ไม่อนุญาตให้ตั้งค่าแรงค์โดยตรง', detail = 'PROTECTED_COLUMN', errcode = 'P0001';
    elsif tg_op = 'UPDATE' and new.rank_code is distinct from old.rank_code then
      raise exception using message = 'ไม่อนุญาตให้แก้ไขแรงค์โดยตรง', detail = 'PROTECTED_COLUMN', errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_rank_code on public.profiles;
create trigger profiles_protect_rank_code before insert or update of rank_code on public.profiles
for each row execute function public.trg_profiles_protect_rank_code();

-- Sync admin-approved high ranks to rank_code; clear only the old rank on revocation.
create or replace function public.trg_profiles_sync_rank_code()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.verified_rank is distinct from old.verified_rank then
    if new.verified_rank is not null then
      new.rank_code := new.verified_rank;
    elsif new.rank_code = old.verified_rank then
      new.rank_code := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_sync_rank_code on public.profiles;
create trigger profiles_sync_rank_code before update of verified_rank on public.profiles
for each row execute function public.trg_profiles_sync_rank_code();

create or replace function public.set_my_rank(p_rank text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sort integer;
begin
  if auth.uid() is null then
    raise exception using message = 'กรุณาเข้าสู่ระบบ', detail = 'UNAUTHENTICATED', errcode = 'P0001';
  end if;
  if p_rank is null then
    update public.profiles set rank_code = null where id = auth.uid();
    return;
  end if;
  select sort_order into v_sort from public.rank_assets
   where rank_code = p_rank and is_active = true;
  if not found then
    raise exception using message = 'ไม่พบแรงค์นี้หรือปิดใช้งานแล้ว', detail = 'BAD_RANK', errcode = 'P0001';
  end if;
  if v_sort >= 10 then
    raise exception using message = 'แรงค์ระดับสูงต้องส่งภาพยืนยัน', detail = 'VERIFICATION_REQUIRED', errcode = 'P0001';
  end if;
  update public.profiles set rank_code = p_rank where id = auth.uid();
end $$;
revoke all on function public.set_my_rank(text) from public, anon;
grant execute on function public.set_my_rank(text) to authenticated;

-- Keep the existing Community Draft and Tier List RPC contracts, but expose the shared display rank
-- through their existing verified_rank field so older clients remain compatible.
create or replace function public.list_community_drafts(
  p_sort text default 'new', p_q text default null,
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (
  id uuid, owner_id uuid, author_name text, handle text, avatar_url text,
  title text, description text, format text, global_ban_pick boolean, game7_rule text,
  version integer, like_count integer, dislike_count integer, my_value smallint,
  published_at timestamptz, updated_at timestamptz, series jsonb,
  verified_category text, verified_rank text)
language sql stable security definer set search_path to '' as $
  select c.id, c.owner_id, p.display_name, p.handle, p.avatar_url,
         c.title, c.description, c.format, c.global_ban_pick, c.game7_rule,
         c.version, c.like_count, c.dislike_count,
         (select r.value from public.community_draft_reactions r where r.draft_id = c.id and r.user_id = auth.uid()),
         c.published_at, c.updated_at,
         case when p_only_id is not null then c.series end,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.community_drafts c
  join public.profiles p on p.id = c.owner_id
  where (p_only_id is null or c.id = p_only_id)
    and (c.hidden = false or c.owner_id = auth.uid() or public.is_admin())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.owner_id)
    and (
      p_q is null or btrim(p_q) = ''
      or c.title ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(c.description, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(p.handle, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
  order by
    case when p_sort = 'liked' then c.like_count end desc nulls last,
    case when p_sort = 'popular' then c.like_count - c.dislike_count end desc nulls last,
    c.published_at desc
  limit least(greatest(p_limit, 1), 51) offset greatest(p_offset, 0)
$;

create or replace function public.list_community_tier_lists(
  p_sort text default 'new', p_q text default null,
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table (
  id uuid, owner_id uuid, author_name text, handle text, avatar_url text,
  title text, description text, patch text, version integer, hero_count integer, preview jsonb,
  like_count integer, dislike_count integer, my_value smallint,
  published_at timestamptz, updated_at timestamptz, data jsonb,
  verified_category text, verified_rank text)
language sql stable security definer set search_path to '' as $
  select c.id, c.owner_id, p.display_name, p.handle, p.avatar_url,
         c.title, c.description, c.patch, c.version, public.tier_hero_count(c.data), public.tier_preview(c.data, 6),
         c.like_count, c.dislike_count,
         (select r.value from public.community_tier_list_reactions r where r.list_id = c.id and r.user_id = auth.uid()),
         c.published_at, c.updated_at,
         case when p_only_id is not null then c.data end,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.community_tier_lists c
  join public.profiles p on p.id = c.owner_id
  where (p_only_id is null or c.id = p_only_id)
    and (c.hidden = false or c.owner_id = auth.uid() or public.is_admin())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.owner_id)
    and (
      p_q is null or btrim(p_q) = ''
      or c.title ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(c.description, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or c.patch ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
      or coalesce(p.handle, '') ilike '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%'
    )
  order by
    case when p_sort = 'liked' then c.like_count end desc nulls last,
    case when p_sort = 'popular' then c.like_count - c.dislike_count end desc nulls last,
    c.published_at desc
  limit least(greatest(p_limit, 1), 51) offset greatest(p_offset, 0)
$;

-- Combo Community metadata also uses the shared display rank without adding per-card queries.
create or replace function public.get_user_combo_meta(p_ids uuid[])
returns table (
  combo_id uuid, like_count integer, dislike_count integer, my_value smallint,
  author_handle text, author_name text, author_verified_rank text)
language sql stable security definer set search_path = '' as $fn$
  select c.id,
         (count(*) filter (where r.value = 1))::int,
         (count(*) filter (where r.value = -1))::int,
         max(r.value) filter (where r.user_id = (select auth.uid())),
         max(p.handle),
         max(p.display_name),
         max(case when p.verified_rank_expires_at > now() then p.verified_rank
                  when p.rank_code is distinct from p.verified_rank then p.rank_code else null end)
  from public.user_combos c
  left join public.user_combo_reactions r on r.combo_id = c.id
  left join public.profiles p on p.id = c.owner_id
  where c.id = any (p_ids)
    and ((c.is_public and not c.hidden) or c.owner_id = (select auth.uid()))
  group by c.id
  limit 100
$fn$;

-- Public profile returns the shared display rank; active verified rank takes precedence.
drop function if exists public.get_public_profile(uuid);
create function public.get_public_profile(p_id uuid)
returns table(id uuid, display_name text, avatar_url text, bio text, preferred_roles text[],
  preferred_heroes uuid[], game_name text, contact_links jsonb, created_at timestamptz,
  verified_category text, verified_rank text, rank_code text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.display_name, p.avatar_url, p.bio, p.preferred_roles, p.preferred_heroes,
         case when auth.uid() is not null then p.game_name end,
         case when auth.uid() is not null then p.contact_links else '[]'::jsonb end,
         p.created_at, p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank else null end,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.profiles p where p.id = p_id;
$$;
revoke all on function public.get_public_profile(uuid) from public;
grant execute on function public.get_public_profile(uuid) to anon, authenticated;

-- Add rank_code to Community comments without adding per-comment queries.
drop function if exists public.list_comments(text, uuid, text, integer, integer, uuid);
create function public.list_comments(p_hero_slug text, p_parent_id uuid default null, p_sort text default 'top',
  p_limit integer default 20, p_offset integer default 0, p_only_id uuid default null)
returns table(id uuid, parent_id uuid, user_id uuid, author_name text, handle text, avatar_url text, is_admin boolean,
  reply_to_name text, reply_to_handle text, body text, created_at timestamptz, edited_at timestamptz, pinned boolean,
  hidden boolean, like_count integer, dislike_count integer, reply_count integer, emoji_counts jsonb,
  my_value smallint, my_emojis text[], verified_category text, rank_code text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.parent_id, c.user_id, p.display_name, p.handle, p.avatar_url,
         exists (select 1 from public.admin_users a where a.user_id = c.user_id and a.role in ('admin', 'super_admin')),
         rp.display_name, rp.handle, c.body, c.created_at, c.edited_at, c.pinned, c.hidden,
         c.like_count, c.dislike_count, c.reply_count, c.emoji_counts,
         (select r.value from public.comment_reactions r where r.comment_id = c.id and r.user_id = auth.uid()),
         coalesce((select array_agg(e.emoji) from public.comment_emojis e where e.comment_id = c.id and e.user_id = auth.uid()), '{}'::text[]),
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.comments c
  join public.profiles p on p.id = c.user_id
  left join public.profiles rp on rp.id = c.reply_to_user_id
  where c.hero_slug = p_hero_slug
    and ((p_only_id is not null and c.id = p_only_id)
      or (p_only_id is null and ((p_parent_id is null and c.parent_id is null) or c.parent_id = p_parent_id)))
    and (c.hidden = false or c.user_id = auth.uid() or public.is_moderator())
    and not exists (select 1 from public.user_blocks b where b.blocker_id = auth.uid() and b.blocked_id = c.user_id)
  order by (c.pinned and p_parent_id is null) desc,
    case when p_parent_id is null and p_sort = 'top' then (c.like_count - c.dislike_count) end desc nulls last,
    case when p_parent_id is not null then c.created_at end asc nulls last, c.created_at desc
  limit least(greatest(p_limit, 1), 101) offset greatest(p_offset, 0)
$$;
grant execute on function public.list_comments(text, uuid, text, integer, integer, uuid) to public, anon, authenticated;

drop function if exists public.following_feed(integer, integer);
create function public.following_feed(p_limit integer default 20, p_offset integer default 0)
returns table(id uuid, hero_slug text, body text, created_at timestamptz, parent_id uuid, user_id uuid,
  author_name text, handle text, avatar_url text, verified_category text, rank_code text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.hero_slug, c.body, c.created_at, c.parent_id, c.user_id, p.display_name, p.handle, p.avatar_url,
         p.verified_category,
         case when p.verified_rank_expires_at > now() then p.verified_rank
              when p.rank_code is distinct from p.verified_rank then p.rank_code else null end
  from public.comments c
  join public.follows f on f.followee_id = c.user_id and f.follower_id = auth.uid()
  join public.profiles p on p.id = c.user_id
  where c.hidden = false and c.hero_slug is not null
  order by c.created_at desc
  limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$$;
revoke all on function public.following_feed(integer, integer) from public, anon;
grant execute on function public.following_feed(integer, integer) to authenticated;
