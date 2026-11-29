# Supporter Badge — Design Spec (RoV LAB)

Repo: bearcarrot/rovlab · Branch: `1.3.0` · Path: `docs/superpowers/specs/2026-11-28-supporter-badge-design.md`
Status: **design approved by the owner (2026-11-28).** No migration written or applied, no application code, no tests run,
nothing deployed.
Production facts below were read (read-only) from project `mttcdaiwuasnkqlxbeqs`, Cloudflare and Vercel on 2026-11-28.

## 1. Intent

Thank people who donate to RoV LAB with a permanent "ผู้สนับสนุน" badge next to their name. It is a thank-you, not a product:

- any amount (no minimum, no price shown anywhere)
- no perks of any kind (no unlocked features, quotas or slots)
- permanent once granted

Why this shape: the site stays on **Vercel Hobby**, which allows non-commercial use only. Asking for donations is not
commercial use; selling features or showing ads is. A free-amount donation with a recognition badge is the closest fit.
A fixed price for the badge would make it a sale, so there is none.

## 2. Decisions already made (by the owner)

| Topic | Decision |
|---|---|
| Model | Donation → badge. No paid tier, no paywall (Coach View stays free) |
| Amount | Any amount |
| Perks | None |
| Duration | Permanent |
| Badge interaction | Tap shows "ผู้สนับสนุน"; tapping outside closes it |
| Sponsors | Hide all sponsor/advertising UI now; keep the code and data for a future Pro plan |
| Data path | Approach **B** (badge flag returned inside the existing author RPCs), with extra care not to break them |
| Icon | Owner's winged-heart artwork; **16px** next to names (same as `VerifiedBadge`) — see §9 |
| Donation buttons | Ko-fi **and** Easy Donate side by side on Home; both hidden inside the Android app |
| Unapplied migration | Check `20261109_community_creator_identity.sql` first (result in §12) before building on those functions |

## 3. Goals, non-goals, anti-goals

Goals: badge visible wherever a creator identity is shown publicly; admin can grant/revoke in one place; zero new
network requests; existing RPC callers (including old cached PWA/TWA bundles) keep working unchanged.

Non-goals: payment integration or webhooks (granting is manual for now), storing donation amounts, badge tiers, a
supporters wall, letting users hide their badge, badge inside share images, badge in the @mention picker.

Anti-goals (a failure even if it "works"): any RPC returning an error or different rows after the migration; lost grants
(anon/auth suddenly getting 401/404); the badge looking like the Verified badge or like official endorsement; any wording
that implies buying the badge; an extra request per page.

## 4. Constraints

- Vercel Hobby = non-commercial → no ads/sponsors shown, no sales. Donation links stay hidden inside the Android app.
- Supabase Free (5 GB egress) → the change adds one boolean per author row only.
- `docs/Design.md`: tokens only (no raw hex), touch target ≥ 44px, no `<button>` inside `<a>`, Lucide or brand SVG
  components for icons, images on R2, `ConfirmDialog`/toast patterns, Thai copy.
- Project rules: nothing applied to production, committed, merged or deployed without explicit approval.

## 5. Approaches considered

| | A. One cached supporter-id list | **B. Flag inside author RPCs (chosen)** |
|---|---|---|
| How | Public `supporters` id list fetched once via `/api/sb` (Cloudflare cache) and checked in `CreatorIdentity` | Each public author RPC returns an extra boolean |
| Requests | +1 small cached request per cache window | none |
| Freshness | up to cache TTL after a grant | immediate |
| Change size | small (1 table, 1 hook, worker allowlist) | larger (8 RPCs re-created + services) |
| Risk | low | higher → mitigated by §7 and §11 |

Owner picked B: no extra request and the badge appears immediately.

## 6. Data model

```sql
create table public.supporters (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null
);
alter table public.supporters enable row level security;
-- no policies: only SECURITY DEFINER functions read or write it
revoke all on table public.supporters from public, anon, authenticated;
```

No amount, channel or note columns (no financial data in the DB). The admin's note goes to `admin_audit_log`.

Admin RPC, modelled on the live `admin_set_verification` (plpgsql, `security definer`, `set search_path = ''`,
`public.is_admin()` check raising `FORBIDDEN`, writes `admin_audit_log`):

```sql
public.admin_set_supporter(p_id uuid, p_on boolean, p_note text default null) returns void
-- p_on = true  → insert ... on conflict (user_id) do nothing
-- p_on = false → delete
-- revoke all from public, anon; grant execute to authenticated (is_admin() inside)
```

`admin_user_detail(p_id)` returns `jsonb` → add key `'is_supporter'` with `create or replace` (no drop needed).

`admin_audit_log` has a CHECK constraint listing allowed actions (`admin_audit_log_action_check`, 25 values today). The
migration re-creates it with every existing value plus `'grant_supporter'` and `'revoke_supporter'`; without this the
admin RPC would fail on its audit insert.

Own profile (`/profile`) loads the user's row straight from `profiles`, which cannot see `supporters`. A tiny
`public.get_my_supporter_status() returns boolean` (security definer, authenticated only) lets that page show the badge.
One request, on that page only.

## 7. Public RPC changes (approach B)

Add **one boolean column, appended last**, computed as
`exists (select 1 from public.supporters s where s.user_id = <author id>)`. No other logic changes.

| RPC (live) | anon exec | New column | Frontend reader | UI |
|---|---|---|---|---|
| `list_comments` | yes | `is_supporter` | `services/community.ts` | `CommentItem` |
| `list_community_drafts` | yes | `is_supporter` | `services/draftSeries.ts`, `features/draft/CommunityDraftSpotlight.tsx` (direct rpc) | Community Drafts, Spotlight |
| `list_community_tier_lists` | yes | `is_supporter` | `services/userTierLists.ts` | Community Tier Lists |
| `get_user_combo_meta` | yes | `author_is_supporter` | `services/combos.ts` | `ComboCard` |
| `get_public_authors` | yes | `is_supporter` | `services/publicAuthors.ts`, `services/userBuilds.ts` | Build, Guide, Learn, Admin Community |
| `get_public_profile_v2` | yes | `is_supporter` | `services/profile.ts` | `ProfileHeroHeader` |
| `following_feed` | **no** | `is_supporter` | `services/community.ts` | `Feed` |
| `list_notifications` | **no** | `actor_is_supporter` | `services/community.ts` | `Notifications` |

Not changed (unused by the current UI or out of scope): `get_public_profile` (v1), `list_hero_comments`, `search_handles`.

Migration rules (all are `RETURNS TABLE`, so adding a column needs `drop function` + `create function`):

1. Start from the **live** definition (`pg_get_functiondef`) captured at implementation time — not from repo files
   (repo and production differ, see §12).
2. One migration file = one transaction: every `drop` is followed by its `create` in the same file.
3. Re-apply the exact live ACL captured beforehand (`proacl`): `revoke all ... from public`, then the same grants
   (anon+authenticated for the six public ones, authenticated only for `following_feed` and `list_notifications`).
4. Keep `security definer`, `set search_path = ''`, language, volatility (`stable`), argument names and defaults.
5. End with `notify pgrst, 'reload schema';`.
6. Same names and arguments → old app bundles keep calling them; the extra JSON field is ignored by old mappers.

## 8. Frontend

- Mappers: read the new field with `?? false`, so the frontend is safe whether it ships before or after the migration.
- Persisted caches: none of these RPC results use a `PERSISTED_PREFIXES` key today; if one is added, bump its version.
- `CreatorIdentity`: new prop `isSupporter?: boolean`; renders `<SupporterBadge />` right after `<VerifiedBadge />`.
  All 12 call sites already pass `userId`; each gets `isSupporter` from its mapper.
- Outside `CreatorIdentity`: `ProfileHeroHeader` (larger size), `Feed`, `Notifications` — next to the existing VerifiedBadge.
- `SupporterBadge` (`src/components/SupporterBadge.tsx`):
  - a `<button type="button" aria-label="ผู้สนับสนุน">` (sibling of the name `Link`, never inside it)
  - opens the existing `Popover` (`components/ui/popover.tsx`, closes on outside `pointerdown` and Esc) with the text
    "ผู้สนับสนุน"
  - 16px visual, ≥ 44px hit area via an absolutely positioned pseudo-element (no layout shift)
  - icon kept inside this one component so swapping it later touches one file (§9)
- `AdminUsers` user detail: a "ผู้สนับสนุน" panel built like the existing Verified Creator panel (buttons
  "ให้ป้ายผู้สนับสนุน" / "ถอดป้ายผู้สนับสนุน" through the page's `ask()` reason dialog; the reason is stored as the note)
  → calls `admin_set_supporter`. Audit labels added for the two new actions.
- `Feed` and `Notifications` rows are links, so there the badge is a static image (`interactive={false}`), not a button.
- Donation block (Home `SupportSection`): add an Easy Donate button next to the Ko-fi one, driven by a new
  `EASYDONATE_URL = "https://easydonate.app/rovlab"` in `siteConfig.ts` (empty string hides it, like `KOFI_URL`; the page
  could not be fetched from the workspace, so its message field is unverified), hidden in the Android app through the same
  `isAndroidApp()` check. Add one line under the buttons: "ใส่ชื่อผู้ใช้ RoV LAB ในข้อความ เพื่อรับป้ายผู้สนับสนุน".
  Wording stays "ขอบคุณ/สนับสนุน", never "ซื้อ". External link: `target="_blank" rel="noopener noreferrer"` as Ko-fi.

## 9. Icon

- **Artwork chosen by the owner (2026-11-28):** winged heart with crown, flask and "SUPPORTER" ribbon. Background removed
  to a transparent PNG (1138×703) — source for all exports. No new colour token needed.
- **Small badge (next to names):** the same artwork, downscaled to **16px tall** (owner's choice, same height as
  `VerifiedBadge`; width follows the artwork's aspect ratio, ≈26px). Its wing silhouette stays recognisable even though the
  ribbon text does not (the popover supplies the words). Embed a tiny WebP (~3× the display size for sharp phone screens,
  a few KB) as a data URI inside `SupporterBadge` → no request at all (CSP `img-src` already allows `data:`).
  `ProfileHeroHeader` uses its larger size, as it does for `VerifiedBadge` (20px).
- **Large uses (proposal):** a larger WebP under a new versioned R2 path, shown only where there is room (inside the
  popover, profile header). Loaded only when visible.

## 10. Hide sponsors

`src/lib/siteConfig.ts`: `export const SPONSORS_ENABLED = false`.

- `SupportSection`: when false, hide the published-sponsor list and the "สนใจลงโฆษณา" block, and do not call
  `fetchPublicSponsors()` (one request fewer on Home).
- Contact: hide the "ลงโฆษณา / ผู้สนับสนุน" topic; `?topic=advertising` falls back to the default topic.
- Untouched: admin sponsors page, `sponsors` table and its one draft row, the `/api/public-sponsors` Worker route, DB topic
  whitelist. Turning the flag on restores everything.

## 11. Verification

1. **Local replica test (before anything touches production):** local PostgreSQL 16 in the workspace. Recreate the
   tables, roles (`anon`, `authenticated`) and the 8 live functions from production DDL (read-only extraction), seed fake
   rows, run each function as anon/authenticated, apply the migration, run again. Pass = identical rows and values except
   the new column; identical `has_function_privilege` results; `admin_set_supporter` rejects non-admins; deleting a user
   cascades.
2. **Repo tests (`node:test`):** a migration test that every dropped function is re-created and re-granted with the same
   roles; `SupporterBadge` rules (aria-label, not inside a link); `SPONSORS_ENABLED=false` hides both blocks and skips the
   sponsor request; existing CSP/SEO/cache tests untouched.
3. `npm run typecheck`, `npm test`, `npx vite build`.
4. **After the owner applies the migration:** query grants for the 8 functions, smoke-call each as anon/authenticated,
   check Supabase advisors.
5. Manual on a Vercel Preview (iPhone Safari): badge in comments, Community Drafts/Tier Lists, Combo, Build, Guide,
   profile, feed, notifications; tap opens, outside tap closes; 375px no overflow; admin grant shows at once.

Rollout order:

0. **Step 0 — creator identity (separate migration, §12):** apply the reviewed `community_creator_identity` change first,
   verify, and only then write the supporter migration on top of the resulting live definitions.
1. Supporter migration (additive, old frontend unaffected).
2. Frontend. Either order with step 1 is safe because mappers default to false.

Applying migrations, merging and deploying all need explicit approval.

## 12. Migration drift check (done 2026-11-28, read-only)

Three repo migrations had no matching name in production `supabase_migrations.schema_migrations`.

### `20261109_community_creator_identity.sql` — not applied; safe to apply as its own step

What it changes compared with production:

| Function | Change | Effect today without it |
|---|---|---|
| `get_public_authors` | + `verified_rank`, `rank_code`; also returns authors of published guides, visible community drafts / tier lists, public combos, and lets admins see all requested authors | Admin Community moderation shows no identity for draft / tier-list authors who have no public build. Guides: 0 of 25 published guides affected today (every guide author also has a public build), but a new guide author without a build would appear anonymous |
| `get_user_combo_meta` | + `author_id`, `author_avatar_url`, `author_verified_category`, `author_rank_code`; `author_verified_rank` becomes "unexpired verified only" | The frontend already reads these fields, so all 183 public combos currently get `null`: no avatar, no Verified badge, `authorId` null (links fall back to the handle) |
| `list_community_drafts`, `list_community_tier_lists` | + `rank_code`; `verified_rank` becomes "unexpired verified only" | Frontend already reads both and shows `verifiedRank \|\| rankCode`, so what users see stays the same. Filters, block list, search escaping, sort and limits are identical to production |

Compatibility checks:

- Every column it reads exists in production (`guides.author_id/status`, `user_builds`, `community_drafts`,
  `community_tier_lists`, `user_combos` visibility columns, `profiles` rank columns). Guide status values in use: `published`.
- No views depend on the four functions.
- The only later applied migration touching them is `20261121020000_my_build_author` (adds the "own profile" clause to
  `get_public_authors`); this file already contains that clause, so nothing is reverted.
- Grants after `drop` + `create` come out identical to today (default privileges grant anon / authenticated /
  service_role; the file's `revoke ... from public` matches today's ACL, which has no PUBLIC entry).
- Exposure: the extra authors it returns already have name / handle / avatar public through the community list RPCs.
- Missing from the file: `notify pgrst, 'reload schema';` → add it.

Plan: apply it as a new migration (current timestamp, same SQL + the reload line), after the local replica test of §11,
then smoke-test the four functions. Mark the old file as superseded in a header comment so nobody applies it twice.

### `20261023_tier_list_allow_duplicates.sql` — already in production

`valid_tier_data` accepts `dup` and `tier_hero_count` counts distinct heroes in production, so it was applied under
another name. No action (optionally note this in the file header).

### `20261110160000_combo_duplicate_guard.sql` — not applied (out of scope)

`combo_hero_ids_key()` does not exist in production, so duplicate public combos are not blocked even though the frontend
already handles the `DUPLICATE_COMBO` error. Unrelated to the badge; separate decision.

## 13. Left to the builder

Exact file split, test layout, popover spacing, admin panel placement, and migration file naming
(`YYYYMMDDHHMMSS_supporter_badge.sql`), within the rules above.
