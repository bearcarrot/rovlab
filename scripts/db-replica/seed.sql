-- Fake data for the replica (fixed UUIDs so before/after rows line up).
-- A = alpha: verified creator, public combo/draft/tier list/build, comments  · B = bravo: regular, follows A, blocks D
-- C = charlie: admin                                                          · D = delta: guide author, no public build, expired verified rank
insert into auth.users (id, email, email_confirmed_at, last_sign_in_at, raw_app_meta_data, created_at) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test', '2026-01-01', '2026-11-01', '{"provider":"email"}', '2026-01-01'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test', '2026-01-02', '2026-11-02', '{"provider":"google"}', '2026-01-02'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test', '2026-01-03', '2026-11-03', '{"provider":"email"}', '2026-01-03'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test', '2026-01-04', '2026-11-04', '{"provider":"email"}', '2026-01-04');

insert into public.profiles (id, display_name, avatar_url, preferred_roles, preferred_heroes, preferred_lanes, created_at, bio, game_name,
  contact, handle, contact_links, account_status, verified_category, verified_rank, verified_rank_expires_at, rank_code) values
  ('00000000-0000-0000-0000-00000000000a', 'Alpha', 'https://assets.rovlab.app/a.webp', '{mage}', '{}', '{mid}', '2026-01-01', 'hi', 'AlphaIGN',
   null, 'alpha', '[{"type":"facebook","url":"https://facebook.com/alpha"}]', 'active', 'streamer', 'conqueror', '2099-01-01', 'master'),
  ('00000000-0000-0000-0000-00000000000b', 'Bravo', null, '{}', '{}', '{}', '2026-01-02', null, null, null, 'bravo', '[]', 'active',
   null, null, null, 'diamond'),
  ('00000000-0000-0000-0000-00000000000c', 'Charlie', null, '{}', '{}', '{}', '2026-01-03', null, null, null, 'charlie', '[]', 'active',
   null, null, null, null),
  ('00000000-0000-0000-0000-00000000000d', 'Delta', null, '{}', '{}', '{}', '2026-01-04', null, null, null, 'delta', '[]', 'active',
   null, 'grandmaster', '2020-01-01', 'gold');

insert into public.admin_users (user_id, role) values ('00000000-0000-0000-0000-00000000000c', 'admin');
insert into public.creator_verifications (user_id, category, public_links, reason, verified_at, approved_by) values
  ('00000000-0000-0000-0000-00000000000a', 'streamer', '["https://example.test"]', 'seed', '2026-02-01', '00000000-0000-0000-0000-00000000000c');

insert into public.comments (id, user_id, hero_slug, body, created_at, parent_id, reply_to_user_id, pinned, hidden, like_count, dislike_count, reply_count, emoji_counts) values
  ('00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-00000000000a', 'aleister', 'top comment', '2026-11-01 10:00', null, null, false, false, 3, 0, 1, '{"fire":1}'),
  ('00000000-0000-0000-0001-000000000002', '00000000-0000-0000-0000-00000000000b', 'aleister', 'reply', '2026-11-01 11:00', '00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-00000000000a', false, false, 0, 0, 0, '{}'),
  ('00000000-0000-0000-0001-000000000003', '00000000-0000-0000-0000-00000000000d', 'aleister', 'hidden one', '2026-11-01 12:00', null, null, false, true, 0, 1, 0, '{}'),
  ('00000000-0000-0000-0001-000000000004', '00000000-0000-0000-0000-00000000000a', 'aleister', 'second', '2026-11-02 09:00', null, null, true, false, 1, 1, 0, '{}');
insert into public.comment_reactions (comment_id, user_id, value) values ('00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-00000000000b', 1);
insert into public.comment_emojis (comment_id, user_id, emoji) values ('00000000-0000-0000-0001-000000000001', '00000000-0000-0000-0000-00000000000b', 'fire');
insert into public.comment_reports (id, comment_id, reporter_id, reason, detail, created_at) values
  ('00000000-0000-0000-0002-000000000001', '00000000-0000-0000-0001-000000000004', '00000000-0000-0000-0000-00000000000b', 'spam', 'x', '2026-11-03');

insert into public.follows (follower_id, followee_id, created_at) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', '2026-10-01');
insert into public.user_blocks (blocker_id, blocked_id, created_at) values ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000d', '2026-10-01');
insert into public.notifications (id, user_id, actor_id, type, comment_id, hero_slug, created_at) values
  ('00000000-0000-0000-0003-000000000001', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'reply', '00000000-0000-0000-0001-000000000001', 'aleister', '2026-11-01 11:05'),
  ('00000000-0000-0000-0003-000000000002', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000d', 'mention', '00000000-0000-0000-0001-000000000003', 'aleister', '2026-11-01 12:05');

insert into public.community_drafts (id, owner_id, title, description, format, global_ban_pick, game7_rule, series, version, like_count, dislike_count, hidden, published_at, updated_at) values
  ('00000000-0000-0000-0004-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alpha draft', 'desc', 'bo3', false, null, '{"games":[]}', 1, 2, 0, false, '2026-11-05', '2026-11-05'),
  ('00000000-0000-0000-0004-000000000002', '00000000-0000-0000-0000-00000000000d', 'Delta draft', null, 'bo1', true, null, '{"games":[]}', 1, 0, 0, false, '2026-11-06', '2026-11-06'),
  ('00000000-0000-0000-0004-000000000003', '00000000-0000-0000-0000-00000000000b', 'Hidden draft', null, 'bo1', false, null, '{"games":[]}', 1, 0, 0, true, '2026-11-07', '2026-11-07');
insert into public.community_draft_reactions (draft_id, user_id, value) values ('00000000-0000-0000-0004-000000000001', '00000000-0000-0000-0000-00000000000b', 1);

insert into public.community_tier_lists (id, owner_id, title, description, patch, data, version, like_count, dislike_count, hidden, published_at, updated_at) values
  ('00000000-0000-0000-0005-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alpha tiers', null, '1.62',
   '{"v":2,"rows":[{"id":"s","label":"S","heroes":["h1","h2"]},{"id":"a","label":"A","heroes":["h3"]}]}', 1, 1, 0, false, '2026-11-05', '2026-11-05'),
  ('00000000-0000-0000-0005-000000000002', '00000000-0000-0000-0000-00000000000d', 'Delta tiers', 'd', '1.62',
   '{"S":["h9"],"A":["h8"]}', 1, 0, 0, false, '2026-11-06', '2026-11-06');
insert into public.community_tier_list_reactions (list_id, user_id, value) values ('00000000-0000-0000-0005-000000000001', '00000000-0000-0000-0000-00000000000b', -1);

insert into public.user_combos (id, owner_id, name, note, hero_ids, is_public, hidden, is_featured, published_at, created_at, updated_at) values
  ('00000000-0000-0000-0006-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alpha combo', null, '{}', true, false, false, '2026-11-05', '2026-11-05', '2026-11-05'),
  ('00000000-0000-0000-0006-000000000002', '00000000-0000-0000-0000-00000000000d', 'Delta combo', null, '{}', true, false, false, '2026-11-06', '2026-11-06', '2026-11-06'),
  ('00000000-0000-0000-0006-000000000003', '00000000-0000-0000-0000-00000000000b', 'Private combo', null, '{}', false, false, false, null, '2026-11-07', '2026-11-07');
insert into public.user_combo_reactions (combo_id, user_id, value) values ('00000000-0000-0000-0006-000000000001', '00000000-0000-0000-0000-00000000000b', 1);

insert into public.user_builds (id, owner_id, name, is_public, hidden, created_at, updated_at) values
  ('00000000-0000-0000-0007-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alpha build', true, false, '2026-11-05', '2026-11-05');
insert into public.guides (id, slug, title, author_id, status, created_at, published_at) values
  ('00000000-0000-0000-0008-000000000001', 'delta-guide', 'Delta guide', '00000000-0000-0000-0000-00000000000d', 'published', '2026-11-06', '2026-11-06');

insert into public.saved_drafts (id, user_id, name, visibility, created_at) values ('00000000-0000-0000-0009-000000000001', '00000000-0000-0000-0000-00000000000a', 'mine', 'public', '2026-11-01');
insert into public.user_tier_lists (id, user_id, name, visibility, created_at) values ('00000000-0000-0000-000a-000000000001', '00000000-0000-0000-0000-00000000000a', 'mine', 'private', '2026-11-01');
insert into public.match_results (id, user_id, result, created_at) values ('00000000-0000-0000-000b-000000000001', '00000000-0000-0000-0000-00000000000a', 'win', '2026-11-01');
insert into public.user_activity_events (id, user_id, event_type, created_at) values ('00000000-0000-0000-000c-000000000001', '00000000-0000-0000-0000-00000000000a', 'login', now());
