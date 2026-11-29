# "มีอะไรใหม่" popup — short design

Date: 2026-11-28 · Branch: `1.3.0` · Approved approach: ก (release notes in code)

## Intent
Players never hear about changes; they only notice them by chance. Show a short Thai "มีอะไรใหม่" popup once per version, without adding any load to Supabase, Vercel or R2.

## Goals / non-goals
- Goal: once per version, a list of user-facing changes in Thai; reopen any time from the menu.
- Goal: zero network requests (notes ship in the bundle; "seen" lives in `localStorage`).
- Non-goal: admin-editable notes (the existing announcements system covers ad-hoc news).
- Anti-goal: two popups stacked on top of each other; a popup on someone's very first visit; donation copy inside the Google Play app.

## Approaches considered
- **ก. Notes in code (picked):** `src/features/whatsNew/releases.ts`, written in the release PR next to `CHANGELOG.md`. Zero requests, versioned with the code, history for free. Cost: notes need a deploy.
- **ข. Reuse announcements:** no code, but the admin must remember every release and history disappears once archived.

## Behavior
- Seen version: `localStorage["rovlab:whats-new:seen:v1"]`. The newest entry in `RELEASES` is the current version (a test keeps it equal to `package.json`).
- Auto popup (once, after the announcement popup has decided and closed):
  - seen < current → every release newer than seen (newest first).
  - seen ≥ current (incl. rollback) → nothing.
  - no seen value → if the browser has used RoV LAB before (any `rovlab…` or `sb-…` key at startup, ignoring the theme key `index.html` writes on every visit) show the current release; otherwise this is a first visit: nothing.
  - storage unavailable → nothing (it could not remember, so it would show every time).
  - Afterwards seen = current.
- Items marked `hideInAndroidApp` (donation-related) are hidden in the Play app; a release with no visible items is skipped.
- Menu entry "มีอะไรใหม่" (Sidebar + MobileDrawer, above the install button) opens every release.

## Calls left to the builder
Dialog styling follows `AnnouncementPopup`; startup snapshot runs as the first import of `main.tsx` so nothing has written storage yet.
