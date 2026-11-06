-- Community Guides MVP: reuse public.guides and its existing admin/category workflows.
-- No new tables, Storage buckets, background jobs, Realtime subscriptions, or polling.
-- Community content is structured in the editor and serialized into the existing Markdown-compatible content column.
-- Official rows keep author_id NULL and remain published.

alter table public.guides
  add column if not exists author_id uuid references public.profiles(id) on delete cascade,
  add column if not exists status text not null default 'published',
  add column if not exists patch_id uuid references public.patches(id) on delete set null,
  add column if not exists published_at timestamptz,
  add column if not exists excerpt text;

alter table public.guides
  drop constraint if exists guides_status_check,
  add constraint guides_status_check
    check (status = any (array['draft'::text, 'published'::text, 'hidden'::text])),
  drop constraint if exists guides_excerpt_length_check,
  add constraint guides_excerpt_length_check
    check (excerpt is null or char_length(excerpt) <= 240),
  drop constraint if exists guides_content_length_check,
  add constraint guides_content_length_check
    check (char_length(content) <= 20000),
  drop constraint if exists guides_community_cover_url_check,
  add constraint guides_community_cover_url_check
    check (author_id is null or cover_url is null or cover_url ~ '^https://assets[.]rovlab[.]app/'),
  drop constraint if exists guides_community_title_length_check,
  add constraint guides_community_title_length_check
    check (author_id is null or char_length(title) between 4 and 100),
  drop constraint if exists guides_community_slug_length_check,
  add constraint guides_community_slug_length_check
    check (author_id is null or char_length(slug) between 1 and 100),
  drop constraint if exists guides_community_hero_refs_limit_check,
  add constraint guides_community_hero_refs_limit_check
    check (author_id is null or cardinality(coalesce(hero_refs, '{}'::uuid[])) <= 10),
  drop constraint if exists guides_community_item_refs_limit_check,
  add constraint guides_community_item_refs_limit_check
    check (author_id is null or cardinality(coalesce(item_refs, '{}'::uuid[])) <= 15);

-- Backfill only the small card excerpt and publish timestamp for existing Official guides.
-- The full content remains unchanged.
update public.guides g
set
  excerpt = coalesce(
    (
      select nullif(
        left(
          trim(
            regexp_replace(
              regexp_replace(paragraph, E'(?m)^\\s*#{1,6}\\s*[^\\n]*', '', 'g'),
              E'[\\r\\n]+', ' ', 'g'
            )
          ),
          180
        ),
        ''
      )
      from regexp_split_to_table(coalesce(g.content, ''), E'\\n\\s*\\n') as parts(paragraph)
      where nullif(
        trim(regexp_replace(paragraph, E'(?m)^\\s*#{1,6}\\s*[^\\n]*', '', 'g')),
        ''
      ) is not null
      limit 1
    ),
    left(g.title, 180)
  ),
  published_at = coalesce(g.published_at, g.created_at, now())
where g.author_id is null
  and (g.excerpt is null or g.published_at is null);

-- Small, targeted indexes for public listing and an author's own guide list.
create index if not exists idx_guides_public_sort
  on public.guides (sort_id asc, created_at desc)
  where status = 'published';

create index if not exists idx_guides_author_updated
  on public.guides (author_id, updated_at desc)
  where author_id is not null;

-- Critical: replace the old unconditional public SELECT policy.
-- Without this, Draft and Hidden rows would be readable through the Supabase Data API.
drop policy if exists "public read guides" on public.guides;

create policy "read published or owned guides"
  on public.guides
  for select
  to public
  using (
    status = 'published'
    or author_id = (select auth.uid())
    or (select public.is_admin())
  );

-- Authors can create Drafts or publish immediately, but suspended accounts cannot write.
create policy "authors insert own guides"
  on public.guides
  for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.account_status = 'active'
    )
  );

-- Authors may edit their own Drafts / Published guides.
-- The WITH CHECK prevents an author from changing author_id or self-restoring a Hidden guide.
-- Existing admin update policy remains the only path that can set status = 'hidden'.
create policy "authors update own visible guides"
  on public.guides
  for update
  to authenticated
  using (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
  )
  with check (
    author_id = (select auth.uid())
    and status in ('draft', 'published')
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.account_status = 'active'
    )
  );

create policy "authors delete own guides"
  on public.guides
  for delete
  to authenticated
  using (author_id = (select auth.uid()));
