# Changelog

All notable changes to RoV LAB are documented here.

## [1.1.6] - 2026-11-27

Design-system consistency pass against `docs/Design.md`, shared-module cleanup and small security hardening.

### Changed
- Use the name "Coach AI" everywhere (UI, admin labels, docs).
- Add a `warn` color token and replace raw Tailwind palette colors (`amber`, `yellow`, `red`, `rose`, `emerald`, `sky`) and hex classes with design tokens; checkboxes use `accent-accent` (the old `accent-[var(--accent,…)]` value was invalid, so those checkboxes showed the browser's default blue).
- Standardize page titles by page family and page wrappers on Counter Pick, Favorites and My Guides; Settings no longer nests a second `<main>` inside the app shell.
- One menu definition (`src/components/layout/nav.tsx`) for Sidebar and MobileDrawer.
- One confirm dialog host, mounted by AppShell. Hero Detail comment delete/block previously fell back to the native browser prompt because that page had no host. Remaining `window.confirm` calls (block user, R2 snapshot actions, admin editor discard, Pro source delete) use the shared dialog.
- Hero and item images in Draft slots, the match hero picker, match analytics, match cards, item usage and the item picker use the shared `HeroIcon` (same cache entry as everywhere else).
- Text fields and dropdowns that used 14px text (iOS zooms into them) in the Tier List/Draft save dialogs, comment report, contact links, Verified Rank, tier row editor and Community Draft list use the shared `Input`, `Textarea`, `Select` and `SearchField`; `Textarea` is now 16px on phones like `Input`.
- Shared `filterChipClass` replaces four hand-written chip class helpers; one `timeAgo` for the whole app.
- Tier List PiP drops its unused light palette and reads the shared share-image colors.
- PWA manifest `theme_color` matches the page background (`#0a0b0e`) like the `theme-color` meta tag.

### Fixed
- Community content reports for a Combo linked to `/combos` (no such route); they now open `/combo?tab=community`.
- Share-image `faint` color now matches the `--text-faint` token.

### Removed
- Unused code: root `components/`, `ComingSoon`, `AskCoach`, `VerifiedRankBadge`, `RoleChips`, `RankFilterRow`, `BuildItemRow`, `tierReason`, `services/insights` and its mock data.

### Security
- `safeNext` rejects control characters and backslashes in `?next=` return paths.
- Stored profile contact links render only when they are `https://` (the database check already enforces this; this is defense in depth).

### Notes
- Adds `docs/MOBILE_APP_PLAN.md` (draft plan: PWA → Google Play TWA → Web Push → App Store), `docs/Design.md` updates and `tests/ui/designSystem.test.ts` (Coach AI name, shared confirm host, shared menu, no raw palette colors).
- No database migrations, production data changes, Edge Function deployments or new dependencies.

## [1.0.0] - 2026-11-18

### Fixed
- #489 Remember the last Liquipedia Pro Stats URL only after the importer validates and successfully reads its data. Restore it after refresh; fall back to the RPL URL when no validated URL is stored.
- #490 Prevent the profile action menu from being clipped by the profile header card.
- #491 Make Patch Notes hero icons 40px and horizontally scrollable without wrapping.
- #495 Fix the Item Build React hook-order error by calling coach quick-chat hooks consistently while data loads.

### Added
- #493 Add a double-tap gesture on a hero portrait to toggle that hero in Favorites. A single tap continues to open the hero page.
- #494 Move Community reporting into a three-dot menu on Draft, Tier List, Combo, and Item Build cards. Admin-only hide and permanent-delete actions are shown after the shared admin-role check.
- #492 Update Draft Assistant and Tier List onboarding to explain draft modes, ranked ban controls, phase filters, and the lane-based Tier List editor.

### Notes
- No database migrations, production data changes, or Proxy changes are included in this version.
