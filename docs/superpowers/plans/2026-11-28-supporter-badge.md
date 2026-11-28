# Supporter Badge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a permanent "ผู้สนับสนุน" badge for donors wherever a creator identity is shown, let admins grant/revoke it, add an Easy Donate button, and hide all sponsor/advertising UI.

**Architecture:** A private `supporters` table read only by SECURITY DEFINER functions. The 8 public author RPCs gain one appended boolean column; the frontend maps it with a strict `=== true` and renders `SupporterBadge` next to `VerifiedBadge`. A prerequisite migration first applies the never-applied `community_creator_identity` change. Every SQL change is proven on a local PostgreSQL 16 replica before it is offered for production.

**Tech Stack:** React 18 + TypeScript (strict) + Vite 6 + Tailwind v4, Supabase Postgres (plpgsql/sql functions, RLS), `node:test` source-assertion tests, local PostgreSQL 16 (`/usr/lib/postgresql/16/bin`), Python PIL for image export.

**Spec:** `docs/superpowers/specs/2026-11-28-supporter-badge-design.md` (branch `1.3.0`)

## Global Constraints

- Branch `1.3.0` from `origin/main` (`89a5408`); version 1.3.0 in `package.json` and `android/twa-manifest.json` (`appVersion`, `appVersionName`; `appVersionCode` 2 → 3); dated `CHANGELOG.md` entry.
- Nothing is applied to production, pushed, merged, deployed or uploaded to R2 without the owner's explicit approval (Task 11 lists each stop). Read-only Supabase queries are allowed.
- Badge copy: tooltip/aria text exactly `ผู้สนับสนุน`. Donation hint exactly `ใส่ชื่อผู้ใช้ RoV LAB ในข้อความ เพื่อรับป้ายผู้สนับสนุน`. Never the word "ซื้อ" near the badge or donation buttons.
- Any amount, no perks, permanent: no amount, channel or expiry is stored anywhere.
- Small badge: 16px tall (`h-4`, same as `VerifiedBadge`); profile header 20px (`h-5`).
- `EASYDONATE_URL = "https://easydonate.app/rovlab"`; `SPONSORS_ENABLED = false`.
- Design.md rules: tokens only (no new hex in `.tsx`), touch target ≥ 44px, no `<button>` inside `<a>`, images on R2 (`ASSETS_BASE`), Thai UI copy, select only needed columns.
- SQL: every changed `RETURNS TABLE` function = `drop function` + `create function` in the same file, new column appended last, `security definer`, `set search_path = ''`, same args/defaults/volatility, grants restored exactly, file ends with `notify pgrst, 'reload schema';`.
- Commits end with:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01PLv78h6EyxxvfAoPnLLS69`.
- Checks before claiming done: `npm run typecheck`, `npm test`, `npx vite build` (repo has no ESLint).

## Review Focus

1. **Lost grants after drop/create** — anon must still execute the six public RPCs and authenticated all eight; otherwise every page with comments/community lists breaks. Pinned by the replica ACL comparison (Task 2 `compare.mjs`, Tasks 3–4).
2. **Old cached app bundles** (PWA/TWA users who have not reloaded) keep calling the same RPCs; the result rows must be byte-for-byte the same apart from the new column. Pinned by the replica before/after diff (Tasks 3–4).
3. **Admin grants twice, revokes a non-supporter, or targets a user id that does not exist** — expect idempotent success for the first two and a clear `NOT_FOUND` error for the third, never a raw FK error. Pinned in `checks.sql` (Task 4).
4. **Badge inside a row that is itself a link** (Feed, Notifications) — tapping must not create a nested interactive element; the badge is a static image there. Pinned by a source test (Task 7).
5. **375px screens with a long display name + Verified + Rank + Supporter** — the identity row must wrap or truncate, never overflow the card. Badge is `shrink-0`; pinned by the manual check in Task 11.

---

### Task 1: Snapshot the live author RPCs (rollback file)

**Files:**
- Create: `supabase/rollback/20261128_author_rpcs_before.sql`
- Test: `tests/security/supporterRollback.test.ts`

**Interfaces:**
- Produces: a SQL file that, run as-is, restores today's 9 functions: `get_public_authors(uuid[])`, `get_user_combo_meta(uuid[])`, `list_community_drafts(text,text,integer,integer,uuid)`, `list_community_tier_lists(text,text,integer,integer,uuid)`, `list_comments(text,uuid,text,integer,integer,uuid)`, `get_public_profile_v2(uuid)`, `following_feed(integer,integer)`, `list_notifications(integer)`, `admin_user_detail(uuid)`. Task 2 loads it as the replica's "before" state.

- [ ] **Step 1: Write the failing test** `rollback snapshot restores all nine author functions with their grants`: reads the file; asserts 8 `drop function if exists public.<name>(` lines (all except `admin_user_detail`), 9 `CREATE OR REPLACE FUNCTION public.<name>(` blocks, `grant execute on function public.following_feed(integer, integer) to authenticated` without `anon`, `grant execute on function public.list_notifications(integer) to authenticated` without `anon`, and anon+authenticated grants for the other six public ones.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/security/supporterRollback.test.ts` → FAIL (file missing).
- [ ] **Step 3: Build the file** from one read-only Supabase query: `select p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid), p.proacl::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in (…9 names…)`. For each: `drop function if exists …;` (not for `admin_user_detail`, which keeps its `jsonb` return), the definition verbatim, `revoke all … from public;` and grants matching `proacl`. Header comment: captured date, project `mttcdaiwuasnkqlxbeqs`, "rollback for 20261128120000 + 20261128130000".
- [ ] **Step 4: Run the test** → PASS.
- [ ] **Step 5: Commit** `chore(db): snapshot live author RPCs as rollback`.

### Task 2: Local replica harness

**Files:**
- Create: `scripts/db-replica/run.sh`, `scripts/db-replica/schema.sql`, `scripts/db-replica/seed.sql`, `scripts/db-replica/checks.sql`, `scripts/db-replica/compare.mjs`

**Interfaces:**
- Consumes: `supabase/rollback/20261128_author_rpcs_before.sql` (Task 1).
- Produces: `scripts/db-replica/run.sh <migration.sql>...` → prints `PASS` and exits 0 when, after applying the given migrations in order, every check row equals the "before" row minus the allowed new keys and every function ACL is unchanged; otherwise prints the diff and exits 1. Env vars: `ALLOW=is_supporter,author_is_supporter,…` (keys allowed to appear) and `BASE=<file.sql>[,<file.sql>]` (migrations applied *before* the "before" capture, so a later migration can be compared against an earlier one's result).

- [ ] **Step 1: `schema.sql`** — generated by one read-only query (column stubs via `format_type`, no data) for: `auth.users` + public `admin_users, admin_audit_log, comment_emojis, comment_reactions, comment_reports, comments, community_draft_reactions, community_drafts, community_tier_list_reactions, community_tier_lists, creator_verifications, follows, guides, match_results, notifications, profiles, saved_drafts, user_activity_events, user_blocks, user_builds, user_combo_reactions, user_combos, user_tier_lists`. Append: `alter table auth.users add primary key (id)`, `alter table public.profiles add primary key (id)`, the live `admin_audit_log_action_check` constraint verbatim, roles `anon`, `authenticated`, `service_role`, an `auth.uid()` stub returning `nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`, and the live definitions of `is_admin`, `is_moderator`, `tier_hero_count`, `tier_preview`.
- [ ] **Step 2: `seed.sql`** — users: `A` (future supporter, has a public combo, draft, tier list, comment), `B` (regular, follows A, has a notification from A), `C` (admin in `admin_users`), `D` (published guide, no public build). One row in every table a function reads, ids as fixed UUID literals.
- [ ] **Step 3: `checks.sql`** — for each of the 8 public functions plus `admin_user_detail`, one `select json_agg(t) from <fn>(…) t` per role context: anon (`set role anon`), authenticated as B (`set role authenticated; set request.jwt.claim.sub = '<B>'`), and admin C for `admin_user_detail`. Each result labelled `-- check:<fn>:<role>`. Plus one ACL query: `has_function_privilege` for anon/authenticated on all 9.
- [ ] **Step 4: `run.sh`** — `initdb` into `mktemp -d`, start on port 54329, load `schema.sql` → rollback snapshot → `seed.sql` → each `BASE` file, run `checks.sql` to `before.json`, apply each migration argument with `psql -v ON_ERROR_STOP=1 -1`, run `checks.sql` to `after.json`, run `node scripts/db-replica/compare.mjs before.json after.json`, stop and delete the cluster (trap on exit). Must not read any env with production credentials.
- [ ] **Step 5: `compare.mjs`** — deep-compares labelled results after deleting keys listed in `ALLOW`; ACL must match exactly; prints `PASS` or the first differences.
- [ ] **Step 6: Run** `scripts/db-replica/run.sh` with no migrations → `PASS` (before = after).
- [ ] **Step 7: Commit** `test(db): local replica harness for author RPC migrations`.

### Task 3: Prerequisite — apply-ready `community_creator_identity`

**Files:**
- Create: `supabase/migrations/20261128120000_community_creator_identity_apply.sql`
- Modify: `supabase/migrations/20261109_community_creator_identity.sql` (header comment only)
- Test: `tests/security/creatorIdentity.migration.test.ts`

**Interfaces:**
- Consumes: Task 2 harness.
- Produces: post-migration shapes used by Task 4 — `get_public_authors` adds `verified_rank text, rank_code text`; `get_user_combo_meta` returns `combo_id, like_count, dislike_count, my_value, author_id, author_handle, author_name, author_avatar_url, author_verified_category, author_verified_rank, author_rank_code`; both community list RPCs add `rank_code text` after `verified_rank`.

- [ ] **Step 1: Write the failing test** `creator identity re-issue matches the reviewed SQL and reloads the schema`: the new file's SQL body (comments stripped) equals the old file's body plus `notify pgrst, 'reload schema';` at the end; old file starts with `-- SUPERSEDED`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Create the new file** (old SQL verbatim + reload line + header "re-issue of 20261109, never applied in production; reviewed 2026-11-28, see spec §12") and add to the old file the header `-- SUPERSEDED: never applied in production. Re-issued as 20261128120000_community_creator_identity_apply.sql. Do not apply this file.`
- [ ] **Step 4: Run the test** → PASS.
- [ ] **Step 5: Replica** `ALLOW=verified_rank,rank_code,author_id,author_avatar_url,author_verified_category,author_rank_code scripts/db-replica/run.sh supabase/migrations/20261128120000_community_creator_identity_apply.sql` → expected: ACL identical; only allowed keys added, **except** two intended changes that must show in the diff and nothing else: `get_public_authors` now returns D (guide author without a build) and returns all requested authors for admin C; `verified_rank` values change only where the old value was a `rank_code` fallback. Record the diff in the commit message body.
- [ ] **Step 6: Commit** `fix(db): re-issue community_creator_identity for apply (not applied)`.

### Task 4: Supporter database migration

**Files:**
- Create: `supabase/migrations/20261128130000_supporter_badge.sql`
- Test: `tests/security/supporterBadge.migration.test.ts`
- Create: `scripts/db-replica/checks-supporter.sql`
- Modify: `scripts/db-replica/run.sh` (optional `POST=<file.sql>` run after the comparison; non-zero exit fails the run)

**Interfaces:**
- Consumes: Task 3 shapes (write each function from its post-Task-3 definition; the other four from the Task 1 snapshot).
- Produces:
  - table `public.supporters(user_id uuid primary key references auth.users(id) on delete cascade, granted_at timestamptz not null default now(), granted_by uuid references auth.users(id) on delete set null)`, RLS on, no policies, `revoke all … from public, anon, authenticated`.
  - `public.admin_set_supporter(p_id uuid, p_on boolean, p_note text default null) returns void` — plpgsql, security definer; `FORBIDDEN` unless `public.is_admin()`; `NOT_FOUND` (`'ไม่พบผู้ใช้'`) if no `public.profiles` row; insert `on conflict (user_id) do nothing` / delete; audit row `(auth.uid(), 'grant_supporter'|'revoke_supporter', p_id, jsonb_build_object('note', nullif(btrim(p_note), '')))` only when the state actually changed. Grant execute to authenticated only.
  - `public.get_my_supporter_status() returns boolean` — sql, stable, security definer; `exists(…where user_id = auth.uid())`; authenticated only.
  - `admin_audit_log_action_check` re-created with every current action plus `'grant_supporter', 'revoke_supporter'`.
  - `admin_user_detail` gains key `'is_supporter'` (create or replace).
  - New appended columns: `is_supporter` on `list_comments`, `list_community_drafts`, `list_community_tier_lists`, `get_public_authors`, `get_public_profile_v2`, `following_feed`; `author_is_supporter` on `get_user_combo_meta`; `actor_is_supporter` on `list_notifications`. Value: `exists (select 1 from public.supporters s where s.user_id = <author/owner/actor id>)`.

- [ ] **Step 1: Write the failing tests** in `supporterBadge.migration.test.ts`:
  - `supporters table is private`: `enable row level security`, `revoke all on table public.supporters from public, anon, authenticated`, no `create policy` mentioning `supporters`, no column named like `amount|price|channel|expires`.
  - `admin_set_supporter checks admin, target and logs`: contains `security definer`, `set search_path = ''`, `public.is_admin()`, `'FORBIDDEN'`, `'NOT_FOUND'`, `'grant_supporter'`, `'revoke_supporter'`, grant to `authenticated` and no grant to `anon`.
  - `audit check keeps every existing action`: the new constraint's array contains all 25 actions from the live constraint (list them in the test) plus the 2 new ones.
  - `each author RPC is dropped, re-created with the flag last, and re-granted`: for the 8 functions, `drop function if exists public.<fn>(<args>)` precedes `create function public.<fn>(`, the `returns table (…)` list ends with the expected column name, and grants match Task 1 (anon only for the six public ones).
  - `migration reloads PostgREST`: ends with `notify pgrst, 'reload schema';`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Write the migration** per Interfaces, in this order: table → constraint → `admin_set_supporter` → `get_my_supporter_status` → `admin_user_detail` → 8 RPCs → reload.
- [ ] **Step 4: Run the tests** → PASS.
- [ ] **Step 5: `checks-supporter.sql`** (plpgsql `do` blocks that `raise exception` on any miss): B calling `admin_set_supporter` → `FORBIDDEN`; C granting A twice → one `supporters` row, one `grant_supporter` audit row; C revoking B (not a supporter) → no error, no audit row; C targeting a random UUID → `NOT_FOUND`; after granting A, every author RPC returns the flag `true` on A's rows and `false` elsewhere, `get_my_supporter_status()` is `true` for A and `false` for B; anon cannot select from `public.supporters`; deleting A from `auth.users` removes A's row.
- [ ] **Step 6: Replica** `BASE=supabase/migrations/20261128120000_community_creator_identity_apply.sql ALLOW=is_supporter,author_is_supporter,actor_is_supporter POST=scripts/db-replica/checks-supporter.sql scripts/db-replica/run.sh supabase/migrations/20261128130000_supporter_badge.sql` → `PASS` (before/after equal apart from the flag, all `false` since nobody is granted yet; then the post checks pass).
- [ ] **Step 7: Commit** `feat(db): supporters table, admin RPC and supporter flag on author RPCs`.

### Task 5: Frontend data layer

**Files:**
- Create: `src/lib/supporter.ts`, `tests/lib/supporter.test.ts`, `tests/security/supporterMappers.test.ts`
- Modify: `src/types/community.ts` (`CommentRow`, `NotificationItem`, `FeedItem`), `src/types/profile.ts` (`Profile`), `src/services/community.ts`, `src/services/profile.ts`, `src/services/publicAuthors.ts`, `src/services/userBuilds.ts`, `src/services/combos.ts`, `src/services/draftSeries.ts`, `src/services/userTierLists.ts`, `src/features/draft/CommunityDraftSpotlight.tsx`, `src/services/adminUsers.ts`

**Interfaces:**
- Consumes: Task 4 column names.
- Produces:
  - `export function readSupporterFlag(value: unknown): boolean` (`value === true`).
  - Field `isSupporter: boolean` on `CommentRow`, `FeedItem`, `Profile` (so `PublicProfile` inherits), `PublicAuthor`, `BuildAuthor`, community draft and tier-list item types, the Spotlight row type, `AdminUserDetail`; `authorIsSupporter: boolean` on `Combo` (default `false` in the base mapper); `actorIsSupporter: boolean` on `NotificationItem`.
  - `export async function getMySupporterStatus(): Promise<boolean>` in `services/profile.ts` (rpc `get_my_supporter_status`; returns `false` on error — the badge is decorative).
  - `export async function setSupporter(id: string, on: boolean, note: string): Promise<void>` in `services/adminUsers.ts` (rpc `admin_set_supporter`; throws `Error(error.message || "ทำรายการไม่สำเร็จ")` like `setVerification`).
- [ ] **Step 1: Write the failing tests**: `readSupporterFlag` → `true` only for `true`; `false` for `"true"`, `1`, `null`, `undefined`, `{}`. Mapper source test: each service file reads its exact field through `readSupporterFlag(r.is_supporter)` / `readSupporterFlag(m.author_is_supporter)` / `readSupporterFlag(r.actor_is_supporter)` / `readSupporterFlag(d.is_supporter)`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the helper, types and mappers. `getProfile` (own `profiles` row) sets `isSupporter: false`; the own-profile page fills it from `getMySupporterStatus()` in Task 7.
- [ ] **Step 4: Run** the two tests and `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: map supporter flag from author RPCs`.

### Task 6: `SupporterBadge` component and images

**Files:**
- Create: `src/components/SupporterBadge.tsx`, `src/assets/supporter-badge-48.webp`, `public/v1/supporter-badge-192.webp`, `tests/ui/supporterBadge.test.ts`
- Modify: `src/lib/siteConfig.ts` (`SUPPORTER_BADGE_URL`)

**Interfaces:**
- Produces: `export function SupporterBadge({ size = "sm", interactive = true, className = "" }: { size?: "sm" | "lg"; interactive?: boolean; className?: string }): JSX.Element` and `export const SUPPORTER_BADGE_URL = \`${ASSETS_BASE}/v1/supporter-badge-192.webp\``.
- [ ] **Step 1: Export images** from the owner's transparent PNG (`supporter-badge.png`, 1138×703) with PIL LANCZOS: 48px tall → `src/assets/supporter-badge-48.webp` (quality 90), 192px tall → `public/v1/supporter-badge-192.webp` (quality 88). Check: small file < 6 KB, large < 40 KB, alpha preserved.
- [ ] **Step 2: Write the failing test** `tests/ui/supporterBadge.test.ts`: source imports `supporter-badge-48.webp?inline`; contains `aria-label="ผู้สนับสนุน"`; interactive branch uses `<Popover` and `type="button"`; non-interactive branch uses `role="img"`; `h-4` for `sm`, `h-5` for `lg`; hit area class `before:-inset-[14px]`; uses `SUPPORTER_BADGE_URL` with `width` and `height`; no `#` hex colour; the two asset files exist and are under the size limits.
- [ ] **Step 3: Run** → FAIL.
- [ ] **Step 4: Implement**: small image `h-4 w-auto` (`lg`: `h-5`), `shrink-0`, `alt=""`; interactive = `Popover` (`align="start"`) whose trigger is the button with `relative before:absolute before:-inset-[14px] before:content-['']` and focus ring classes from Design.md; popover body `p-3` with the 192px image shown at 96px tall (`width`/`height` set, `decoding="async"`) and the text `ผู้สนับสนุน` (`text-sm font-medium`). Non-interactive = `<span role="img" aria-label="ผู้สนับสนุน" title="ผู้สนับสนุน">` with the small image.
- [ ] **Step 5: Run** the test, `npm run typecheck`, `npx vite build` → PASS; confirm the built JS contains a `data:image/webp;base64` string for the small image (no request).
- [ ] **Step 6: Commit** `feat: SupporterBadge component and badge images`.

### Task 7: Show the badge

**Files:**
- Modify: `src/components/CreatorIdentity.tsx`, the 12 `<CreatorIdentity` call sites (`CommentItem.tsx`, `CommunityTierLists.tsx` ×2, `CommunityDrafts.tsx` ×2, `CommunityDraftSpotlight.tsx`, `ComboCard.tsx`, `BuildCard.tsx`, `BuildDetail.tsx`, `GuideDetail.tsx`, `Learn.tsx`, `AdminCommunity.tsx`), `src/features/profile/ProfileHeroHeader.tsx`, `src/pages/PlayerProfile.tsx`, `src/pages/Profile.tsx`, `src/pages/Feed.tsx`, `src/pages/Notifications.tsx`
- Test: `tests/ui/supporterPlacement.test.ts`

**Interfaces:**
- Consumes: `SupporterBadge` (Task 6), mapped fields (Task 5).
- Produces: `CreatorIdentityProps.isSupporter?: boolean`; `ProfileHeroHeader` prop `isSupporter?: boolean`.
- [ ] **Step 1: Write the failing test**: every `<CreatorIdentity` in `src/` passes `isSupporter=`; `CreatorIdentity.tsx` renders `{isSupporter && <SupporterBadge` right after `<VerifiedBadge`; `Feed.tsx` and `Notifications.tsx` render `<SupporterBadge interactive={false}`; `ProfileHeroHeader.tsx` renders `<SupporterBadge size="lg"`; `Profile.tsx` calls `getMySupporterStatus`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the prop and placements (Combo passes `combo.authorIsSupporter`, Notifications `n.actorIsSupporter`). `Profile.tsx`: one `useAsync(() => getMySupporterStatus(), [userId])` for the header only.
- [ ] **Step 4: Run** the test and `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: show supporter badge next to creator names`.

### Task 8: Admin grant/revoke

**Files:**
- Modify: `src/pages/AdminUsers.tsx`
- Test: `tests/ui/adminSupporter.test.ts`

**Interfaces:**
- Consumes: `setSupporter`, `AdminUserDetail.isSupporter` (Task 5).
- Produces: `function SupporterPanel({ d, busy, ask }: { d: AdminUserDetail; busy: boolean; ask: Ask })` rendered next to `VerificationPanel`, following its pattern (Panel + Button + `ask({ title, reason, danger, run })`) instead of a Switch, so the page stays consistent.
- [ ] **Step 1: Write the failing test**: `AdminUsers.tsx` contains `function SupporterPanel`, `setSupporter(d.id, true, r)`, `setSupporter(d.id, false, r)`, panel title `ผู้สนับสนุน`, buttons `ให้ป้ายผู้สนับสนุน` / `ถอดป้ายผู้สนับสนุน` (the latter with `danger: true`), and audit labels `grant_supporter: "ให้ป้ายผู้สนับสนุน"`, `revoke_supporter: "ถอดป้ายผู้สนับสนุน"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; the reason prompt reads `ระบุโน้ต เช่น Ko-fi 28 พ.ย.` and is passed as `p_note`; the panel shows the current state in one line (`เป็นผู้สนับสนุน` / `ยังไม่เป็นผู้สนับสนุน`).
- [ ] **Step 4: Run** the test and `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(admin): grant and revoke supporter badge`.

### Task 9: Home donation block, sponsors flag, contact topics

**Files:**
- Modify: `src/lib/siteConfig.ts`, `src/features/home/SupportSection.tsx`, `src/services/contact.ts`, `src/pages/Contact.tsx`
- Test: `tests/ui/supportSection.test.ts`

**Interfaces:**
- Produces: `export const SPONSORS_ENABLED = false as boolean;`, `export const EASYDONATE_URL = "https://easydonate.app/rovlab" as string;`, `export const VISIBLE_CONTACT_TOPICS` (= `CONTACT_TOPICS` without `advertising` when `!SPONSORS_ENABLED`); `topicFromParam` validates against `VISIBLE_CONTACT_TOPICS`. `AdminContact.tsx` keeps using `CONTACT_TOPICS` (labels for old messages).
- [ ] **Step 1: Write the failing test**: `SupportSection.tsx` contains `const showEasyDonate = Boolean(EASYDONATE_URL) && !isAndroidApp();`, keeps `const showKofi = Boolean(KOFI_URL) && !isAndroidApp();` (existing test), calls `getPublicSponsors()` only inside `if (!SPONSORS_ENABLED) return` guard, renders the `สนใจลงโฆษณา` block only under `SPONSORS_ENABLED &&`, contains the exact donation hint, Easy Donate link has `target="_blank"` and `rel="noopener noreferrer"`; `Contact.tsx` maps `VISIBLE_CONTACT_TOPICS`; `contact.ts` `topicFromParam` uses `VISIBLE_CONTACT_TOPICS`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**: the donation card shows when `showKofi || showEasyDonate`; buttons `สนับสนุนผ่าน Ko-fi` and `สนับสนุนผ่าน Easy Donate` side by side (`flex flex-wrap gap-2`, same `btnBase` classes); keep the existing voluntary line and add the hint under it; update the file comment (sponsors hidden by flag).
- [ ] **Step 4: Run** this test plus `tests/pwa/androidApp.test.ts` and `tests/cloudflare/publicEndpoints.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(home): Easy Donate button, supporter hint, hide sponsors behind a flag`.

### Task 10: Docs and version

**Files:**
- Modify: `docs/Design.md`, `CHANGELOG.md`, `package.json`, `android/twa-manifest.json`

- [ ] **Step 1:** `docs/Design.md`: §5.3 add `SupporterBadge` (path, `size`, `interactive={false}` inside links); §3.9 note it as a brand image; §7.2 note `SPONSORS_ENABLED`; §12 nothing new. Also add the same edits to the claude.ai Project copy `claude/Design.md` only when the owner asks.
- [ ] **Step 2:** `package.json` 1.3.0; `twa-manifest.json` `appVersion`/`appVersionName` 1.3.0, `appVersionCode` 3; `CHANGELOG.md` `## [1.3.0] - <date>` with Added (badge, admin panel, Easy Donate), Changed (sponsor/advertising UI hidden; combo cards now get author id/avatar/Verified after the prerequisite migration), Database (two migrations, not yet applied until approved).
- [ ] **Step 3: Run** `npm test` → PASS (androidApp version test included).
- [ ] **Step 4: Commit** `docs: supporter badge in Design.md, changelog, version 1.3.0`.

### Task 11: Verify, then stop for approvals

- [ ] **Step 1:** `npm run typecheck`, `npm test`, `npx vite build` → all pass; replica run for Task 3 + Task 4 → `PASS`.
- [ ] **Step 2:** Review `git diff origin/main...1.3.0` for stray edits, raw hex, `supabase.from` in components, nested buttons in links.
- [ ] **Step 3: STOP — ask the owner**, one item at a time, before each of:
  1. Pre-apply drift check (read-only): live definitions of the 9 functions still equal the Task 1 snapshot; if not, stop and re-plan.
  2. Apply `20261128120000_community_creator_identity_apply` (Supabase `apply_migration`), then smoke-call the 4 functions as anon and check grants.
  3. Apply `20261128130000_supporter_badge`, then smoke-call all 8 + `get_my_supporter_status`, check grants and `get_advisors`.
  4. Upload `public/v1/supporter-badge-192.webp` to R2 at `v1/supporter-badge-192.webp`.
  5. Push `1.3.0` and open one PR (CI runs then).
- [ ] **Step 4: Manual check on the Vercel Preview (iPhone Safari, 375px):** badge on comments, Community Drafts/Tier Lists, Spotlight, Combo, Build, Guide, Learn, own and public profile, Feed, Notifications; tap opens / outside tap closes; long name row wraps without overflow; admin grant shows immediately; Home shows Ko-fi + Easy Donate and no sponsor/advertising blocks; `/contact?topic=advertising` falls back to "ติชม / เสนอแนะ".
