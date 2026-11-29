-- Local replica schema for testing author-RPC migrations (see scripts/db-replica/run.sh).
-- Column stubs generated 2026-11-28 from production (read-only, format_type) for every table the author RPCs read.
-- No production data. Constraints are only what the migrations under test depend on.

create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
grant usage on schema public, auth to anon, authenticated, service_role;

-- Same default privileges as production (pg_default_acl for owner postgres in public): no PUBLIC execute on new functions.
alter default privileges for role postgres in schema public revoke execute on functions from public;
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;

create table auth.users (instance_id uuid, id uuid, aud character varying(255), role character varying(255), email character varying(255), encrypted_password character varying(255), email_confirmed_at timestamp with time zone, invited_at timestamp with time zone, confirmation_token character varying(255), confirmation_sent_at timestamp with time zone, recovery_token character varying(255), recovery_sent_at timestamp with time zone, email_change_token_new character varying(255), email_change character varying(255), email_change_sent_at timestamp with time zone, last_sign_in_at timestamp with time zone, raw_app_meta_data jsonb, raw_user_meta_data jsonb, is_super_admin boolean, created_at timestamp with time zone, updated_at timestamp with time zone, phone text, phone_confirmed_at timestamp with time zone, phone_change text, phone_change_token character varying(255), phone_change_sent_at timestamp with time zone, confirmed_at timestamp with time zone, email_change_token_current character varying(255), email_change_confirm_status smallint, banned_until timestamp with time zone, reauthentication_token character varying(255), reauthentication_sent_at timestamp with time zone, is_sso_user boolean, deleted_at timestamp with time zone, is_anonymous boolean);
create table public.admin_audit_log (id uuid, admin_id uuid, action text, target_user_id uuid, meta jsonb, created_at timestamp with time zone);
create table public.admin_users (user_id uuid, role text);
create table public.comment_emojis (comment_id uuid, user_id uuid, emoji text, created_at timestamp with time zone);
create table public.comment_reactions (comment_id uuid, user_id uuid, value smallint, created_at timestamp with time zone);
create table public.comment_reports (id uuid, comment_id uuid, reporter_id uuid, reason text, detail text, created_at timestamp with time zone);
create table public.comments (id uuid, user_id uuid, hero_slug text, guide_id uuid, body text, created_at timestamp with time zone, parent_id uuid, reply_to_user_id uuid, edited_at timestamp with time zone, pinned boolean, hidden boolean, like_count integer, dislike_count integer, reply_count integer, emoji_counts jsonb);
create table public.community_draft_reactions (draft_id uuid, user_id uuid, value smallint, created_at timestamp with time zone);
create table public.community_drafts (id uuid, source_draft_id uuid, owner_id uuid, title text, description text, format text, global_ban_pick boolean, game7_rule text, series jsonb, version integer, like_count integer, dislike_count integer, hidden boolean, published_at timestamp with time zone, updated_at timestamp with time zone);
create table public.community_tier_list_reactions (list_id uuid, user_id uuid, value smallint, created_at timestamp with time zone);
create table public.community_tier_lists (id uuid, source_id uuid, owner_id uuid, title text, description text, patch text, data jsonb, version integer, like_count integer, dislike_count integer, hidden boolean, published_at timestamp with time zone, updated_at timestamp with time zone);
create table public.creator_verifications (user_id uuid, category text, public_links jsonb, reason text, evidence_ref text, approved_by uuid, verified_at timestamp with time zone, revoked_at timestamp with time zone, revoked_by uuid, revoke_reason text);
create table public.follows (follower_id uuid, followee_id uuid, created_at timestamp with time zone);
create table public.guides (id uuid, slug text, title text, cover_url text, category_id uuid, difficulty text, reading_minutes integer, content text, hero_refs uuid[], item_refs uuid[], created_at timestamp with time zone, updated_at timestamp with time zone, sort_id integer, author_id uuid, status text, patch_id uuid, published_at timestamp with time zone, excerpt text);
create table public.match_results (id uuid, user_id uuid, result text, score_blue smallint, score_red smallint, duration_sec integer, played_at timestamp without time zone, my_team text, my_hero_id uuid, my_hero_name text, my_kills smallint, my_deaths smallint, my_assists smallint, my_gold integer, my_rating numeric(4,1), my_mvp boolean, players jsonb, ocr_edited boolean, created_at timestamp with time zone, my_items text[], share_items boolean, my_items_src text[], my_items_margin real[]);
create table public.notifications (id uuid, user_id uuid, actor_id uuid, type text, comment_id uuid, hero_slug text, created_at timestamp with time zone, read_at timestamp with time zone);
create table public.profiles (id uuid, display_name text, avatar_url text, preferred_roles text[], preferred_heroes uuid[], created_at timestamp with time zone, bio text, game_name text, contact text, avatar_updated_at timestamp with time zone, handle text, contact_links jsonb, account_status text, verified_category text, verified_rank text, verified_rank_expires_at timestamp with time zone, verified_openid text, rank_code text, preferred_lanes text[]);
create table public.saved_drafts (id uuid, user_id uuid, name text, my_team jsonb, enemy_team jsonb, created_at timestamp with time zone, description text, format text, global_ban_pick boolean, game7_rule text, series jsonb, visibility text, updated_at timestamp with time zone);
create table public.user_activity_events (id uuid, user_id uuid, event_type text, metadata jsonb, created_at timestamp with time zone);
create table public.user_blocks (blocker_id uuid, blocked_id uuid, created_at timestamp with time zone);
create table public.user_builds (id uuid, owner_id uuid, hero_id uuid, name text, note text, challenger_spell_id uuid, is_public boolean, hidden boolean, published_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone);
create table public.user_combo_reactions (combo_id uuid, user_id uuid, value smallint, created_at timestamp with time zone);
create table public.user_combos (id uuid, owner_id uuid, name text, note text, hero_ids uuid[], is_public boolean, hidden boolean, is_featured boolean, published_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone);
create table public.user_tier_lists (id uuid, user_id uuid, name text, description text, patch text, data jsonb, visibility text, created_at timestamp with time zone, updated_at timestamp with time zone);
-- Admin menu counts (20261129100000_admin_menu_counts.sql), column stubs from production 2026-11-29.
create table public.contact_messages (id uuid, user_id uuid, name text, email text, topic text, message text, page text, status text, admin_note text, reviewed_at timestamp with time zone, created_at timestamp with time zone);
create table public.rank_verification_requests (id uuid, user_id uuid, openid text, requested_rank text, evidence_key text, status text, ai_result jsonb, ai_model text, ai_prompt_version text, decision_reason text, reviewed_by uuid, reviewed_at timestamp with time zone, expires_at timestamp with time zone, created_at timestamp with time zone);
create table public.coach_feedback (id uuid, user_id uuid, rating text, question text, answer text, comment text, page text, context text, status text, admin_note text, reviewed_by uuid, reviewed_at timestamp with time zone, created_at timestamp with time zone);
create table public.community_content_reports (id uuid, content_kind text, content_id uuid, reporter_id uuid, reason text, detail text, status text, created_at timestamp with time zone, updated_at timestamp with time zone);

-- Constraints the migrations under test rely on.
alter table auth.users add primary key (id);
alter table public.profiles add primary key (id);
alter table public.admin_audit_log alter column id set default gen_random_uuid(), alter column created_at set default now(),
  alter column action set not null;
alter table public.admin_audit_log add constraint admin_audit_log_action_check check ((action = ANY (ARRAY['grant_admin'::text, 'revoke_admin'::text, 'remove_avatar'::text, 'clear_bio'::text, 'clear_game_name'::text, 'clear_contacts'::text, 'hide_comments'::text, 'unhide_comments'::text, 'set_role'::text, 'grant_verification'::text, 'update_verification'::text, 'revoke_verification'::text, 'suspend_account'::text, 'reinstate_account'::text, 'pin_comment'::text, 'unpin_comment'::text, 'hide_comment'::text, 'unhide_comment'::text, 'hide_community_draft'::text, 'unhide_community_draft'::text, 'delete_community_draft'::text, 'hide_tier_list'::text, 'unhide_tier_list'::text, 'delete_tier_list'::text, 'manage_pro_source'::text])));
alter table public.admin_audit_log add constraint admin_audit_log_meta_check check (((meta IS NULL) OR (pg_column_size(meta) <= 2048)));

-- auth.uid() as Supabase resolves it from the request JWT; the checks set request.jwt.claim.sub.
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- Live helper functions (verbatim, 2026-11-28).
CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.admin_users
                 where user_id = auth.uid() and role in ('admin', 'super_admin'));
$function$;

CREATE OR REPLACE FUNCTION public.is_moderator()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.admin_users
                 where user_id = auth.uid() and role in ('moderator', 'admin', 'super_admin'));
$function$;

CREATE OR REPLACE FUNCTION public.tier_hero_count(p jsonb)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    case when (p -> 'v') is not null
      then (
        select count(distinct t.x)::int from (
          select x from jsonb_array_elements(p -> 'rows') r, jsonb_array_elements_text(r -> 'heroes') x
          union all
          select x from jsonb_each(coalesce(p -> 'lanes', '{}'::jsonb)) l, jsonb_each(l.value) c, jsonb_array_elements_text(c.value) x
        ) t(x)
      )
      else (select count(distinct x)::int from jsonb_each(p) e, jsonb_array_elements_text(e.value) x)
    end, 0)
$function$;

CREATE OR REPLACE FUNCTION public.tier_preview(p jsonb, n integer DEFAULT 6)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(h.id order by h.ord, h.pos), '[]'::jsonb)
  from (
    select x.id, x.pos, t.ord
    from (
      select r.value -> 'heroes' as heroes, r.ord::int as ord
      from jsonb_array_elements(case when (p -> 'v') is not null then p -> 'rows' else '[]'::jsonb end) with ordinality as r(value, ord)
      union all
      select e.value, array_position(array['S+', 'S', 'A', 'B', 'C'], e.key)
      from jsonb_each(case when (p -> 'v') is null then p else '{}'::jsonb end) e
      union all
      select c.value, 1000
      from jsonb_each(case when (p -> 'v') is not null then coalesce(p -> 'lanes', '{}'::jsonb) else '{}'::jsonb end) l, jsonb_each(l.value) c
    ) t, jsonb_array_elements_text(t.heroes) with ordinality as x(id, pos)
    order by t.ord, x.pos
    limit greatest(n, 0)
  ) h
$function$;
