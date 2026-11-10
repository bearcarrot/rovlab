# RoV LAB — UX/UI Audit

Date: 2026-11-10
Scope: source-level audit of the application routes and shared presentation components.

## Coverage

The route table in `src/App.tsx` contains 40 route entries and 37 lazy page exports. The audit covered the shared shell and navigation, the page modules, typography and theme tokens, reusable cards/badges, and the shared empty/error/loading states.

| Area | Routes / pages reviewed |
|---|---|
| Core game tools | Home, Heroes, Hero Detail, Tier List, Counter Pick, Combo, Draft Assistant, Matchup |
| Builds and game data | Item Build, Build Detail, Build Editor, Game Data, Game Data Detail, Patch Notes |
| Player and analytics | Stats, Matches, Favorites, Profile, Player Profile, User Profile |
| Community | Learn, Guide Detail, Guide Editor, My Guides, Feed, Notifications |
| Account and support | Login, Register, Forgot Password, Reset Password, Contact |
| Operations and legal | Admin Hub, Not Found, Privacy, Terms, Disclaimer, Data Sources, Community Guidelines |

## Existing system retained

- AppShell provides one responsive application shell and a shared `max-w-6xl` content boundary.
- Tailwind theme tokens already define the RoV LAB dark surfaces, accent gold, utility blue, text, border, and tier colors.
- Kanit is the display family and IBM Plex Sans Thai is currently loaded and configured for body text. Keep the loaded font family in sync with Tailwind configuration; do not silently rename it to a family that is not actually loaded.
- Shared Card, Badge, EmptyState, ErrorState, PageNav, and Toast components already exist.
- Page-specific narrower widths (for example auth forms, editor forms, feed and notifications) are intentional content constraints rather than defects.

## Changes in this audit

1. Standardized breadcrumb back control to a 40px touch target, with consistent hover and keyboard-focus treatment.
2. Standardized EmptyState and ErrorState spacing, minimum height, readable line-height, semantic status/alert roles, and retry touch target.
3. Added a reusable page-loading skeleton and connected it to the shared AppShell Suspense boundary so route transitions no longer reserve a large blank area.
4. Added a consistent visible keyboard-focus outline for links and common interactive controls.
5. Disabled pulse animation for reduced-motion users.
6. Aligned the browser theme-color with the actual RoV LAB background token.

## Findings and follow-up

- Most feature page titles already use the same display font, 20px scale, and semibold weight. Home, Patch Notes, and detail/editor contexts have deliberate hierarchy variations; do not flatten these into one template.
- Main content width is standardized at the shell level, while selected pages use narrower inner widths for forms, feeds, notifications, and editing workflows.
- Many feature-specific cards and controls are composed inline with Tailwind classes. Continue consolidating only when patterns are truly equivalent; avoid a broad class replacement that changes interaction or feature-specific information density.
- The source audit does not prove visual parity across actual iOS Safari, Android Chrome, installed PWA, tablet, and desktop. Those require runtime screenshots and interaction checks. No production deployment or data-layer change is part of this audit.

## Manual visual QA checklist

- [ ] iPhone Safari and iOS installed PWA: safe areas, bottom navigation, drawers, keyboard, dialogs, horizontal overflow.
- [ ] Android Chrome and installed PWA: touch targets, viewport resizing, dialogs, bottom navigation.
- [ ] Tablet: navigation transition, grid density, form widths.
- [ ] Desktop: sidebar, content max width, hover/focus states, dense tables and cards.
- [ ] Loading, empty, error, and retry states on representative pages from each feature family.
- [ ] Keyboard-only navigation and reduced-motion behavior.
