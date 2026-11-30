# Light theme and theme switch (system / dark / light): Design Spec (RoV LAB)

Repo: bearcarrot/rovlab · Branch: `1.5.0` (from `main` @ `0715893`, after PR #520) · Path: `docs/superpowers/specs/2026-11-30-light-theme-design.md`
Status: **approved by the owner (2026-11-30)**, with §11 answered: everyone starts on System. **Implemented on branch `1.5.0`.** Plan: `docs/superpowers/plans/2026-11-30-light-theme.md`.

## 1. Intent

The owner asked for a theme switch (system / dark / light) together with the bilingual UI; it was dropped from 1.4.0 and is
now its own project. RoV LAB has been dark-only since V1.1.2 (`docs/V1.1.2-theme-fallback.md`). The earlier light theme was
removed (decision 2026-11-27, Design.md §3.2) because role, lane, hero-name and icon components assumed light-on-dark,
and fixing them one by one beside a second styling path was not good enough. Design.md §3.2 says a new light theme must be
a separate project with a **whole token set** and an **audit of every component**. This is that project.

## 2. Decisions made by the owner (2026-11-30)

| Topic | Decision |
|---|---|
| Palette | **Option B, cool gray** (light gray page, white cards, darker gold) |
| First visit | **Follow the device** (`prefers-color-scheme`) |
| Role / Lane icons | White icons are **inverted** in the light theme (hero and item images are not) |
| Branch | `1.5.0`, separate from the 1.4.x language work |
| Returning players (§11) | **Everyone starts on System**, including players who visited before (their saved `dark` was written by the dark lock) |

## 3. Goals, non-goals, anti-goals

**Goals**
- Three choices in Settings: ตามระบบ / มืด / สว่าง (System / Dark / Light). Default: System. "System" follows OS changes live.
- No flash of the wrong theme: the theme is set before first paint (as the dark lock is today).
- Every public page reads well in light at 375 / 768 / 1024 px: text and gold pass WCAG AA 4.5:1 on every light surface.
- The dark theme looks exactly as it does now.

**Non-goals**
- No per-account (server) theme; it stays browser-local like every other setting.
- Share images (canvas), the PWA manifest colors and the Android app splash stay dark.
- Admin pages are not audited (they follow tokens wherever they already use them).

**Anti-goals (a failure even if it "works")**
- A second styling path: no `dark:` / `light:` class pairs in components, no per-component theme branches. Light is a
  token swap plus a short, named list of exceptions.
- White role/lane icons or white text on a white card anywhere a player can reach.
- Dark users noticing any change.

## 4. Approaches considered

1. **Token swap (chosen).** All colors already go through CSS variables (`--bg`, `--text`, `--accent` …, Design.md §3.1).
   A `[data-theme="light"]` block in `src/index.css` gives each token its light value; the shadow becomes a token too.
   The audit then fixes the places that bypass tokens. One source of truth, dark untouched.
2. **Tailwind `dark:` variants per component.** Rejected: it is the second styling path Design.md forbids and the
   reason the last light theme was removed.
3. **A separate light stylesheet that overrides component classes.** Rejected: brittle, grows with every component.

## 5. Light tokens (palette B, contrast-checked)

Values chosen so text tokens reach **≥ 4.6:1** on `--bg`, `--bg-surface`, `--bg-raised` and on their own `/10` tint
over a card (computed with the WCAG formula; a test will assert it). The gold is a little darker than the preview card
(#B5730F) so gold text stays readable.

| Token | Dark (unchanged) | Light |
|---|---|---|
| `--bg` | #0A0B0E | **#F2F4F7** |
| `--bg-surface` | #14161B | **#FFFFFF** |
| `--bg-raised` | #1C1F26 | **#EBEEF3** |
| `--border` | #262A33 | **#DCE0E6** |
| `--text` | #F2F3F5 | **#111318** |
| `--text-muted` | #8B909B | **#525A68** |
| `--text-faint` | #7D838F | **#646A77** |
| `--accent` | #E8A33D | **#945E0C** |
| `--accent-fg` | #0A0B0E | **#FFFFFF** |
| `--rift` | #4C8DFF | **#205FEB** |
| `--win` | #3DD68C | **#147A3A** |
| `--warn` | #FBBF24 | **#AB4F09** |
| `--loss` | #E5484D | **#CC2121** |
| `--loss-fg` | #FF8589 | **#B91C1C** |
| `--shadow-card` (new) | today's `shadow-card` value | soft gray shadow, no inset highlight |

Tier badge colors stay as they are (white text on saturated fills reads in both themes). `color-scheme` and the
`theme-color` meta follow the theme (`#F2F4F7` in light).

## 6. Choosing the theme

- Setting key **`rovlab:settings:theme-mode`** = `system` | `dark` | `light`, default `system`. The old key
  `rovlab:settings:theme` is no longer read: since V1.1.2 the boot script wrote `dark` into it for **every** visitor,
  so it says nothing about what a player chose (see §11, question 1).
- Resolved theme = the saved mode, or for `system` `matchMedia("(prefers-color-scheme: light)")`. Blocked storage →
  `system`.
- `index.html` sets `data-theme`, the `dark` class (kept for dark only), `color-scheme` and `theme-color` before first
  paint, with the same rules as the app code (a test checks they agree). While the mode is `system`, the app listens
  for OS changes and switches without a reload.
- Settings gets a **ธีม** section with three chips (ตามระบบ / มืด / สว่าง), like the language section. Switching applies
  at once (no reload). "Reset settings" returns to `system`. Both keys stay in What's New's ignored-keys list.
- No header button: the header already holds menu, language, rank and account at 375 px.

## 7. The audit (what "every component" means here)

A scan on `0715893` found 63 non-admin files with colors outside the tokens. Each falls in one rule:

| Kind | Rule in light | Examples |
|---|---|---|
| Text or overlay **on an image** (hero art, banners) | Stays white on a dark scrim, in both themes. The scrim is part of the image treatment | hero headers, profile banner, Coach button art |
| Backdrops (`bg-black/xx` behind dialogs, drawers) | Unchanged | confirm dialog, mobile drawer |
| White/black used as page text or surface | Replace with tokens (`text-text`, `bg-bg-surface` …) | Home hero card, badges, switches, notification rows |
| Glows, inset highlights, `rgba(255,255,255,…)` sheens | Token or removed in light | `shadow-card`, auth page glows, Legal/Contact sheens |
| White monochrome icons (Role, Lane via `FilterIcon`) | `filter: invert(1)` in light via one class on `FilterIcon` | role/lane filters, lane grid, tier list |
| Brand colors (Google, LINE, Discord, flags, Ko-fi / Easy Donate) | Unchanged, except logos that were filtered *for* dark get the filter only in dark | contact app icons, donate buttons |
| Data colors (tiers, effect tags, custom tier colors) | Unchanged when they sit on their own fill with readable text (`readableText.ts`); light-on-dark tag text gets a light value | effect tags, custom tiers |
| Seasonal effects | Checked by eye; glows that vanish on light get a darker variant or a lower opacity | Loy Krathong, New Year, Christmas, Halloween |
| Canvas share images, PiP tier list | Stay dark (they are images) | `lib/share-image/*`, `OfficialTierListPiP` |

The design-system test gets a rule: raw `white` / `black` utilities and color literals are allowed only in files on a
reviewed list (each with the rule above that permits it), so new light-on-dark assumptions fail CI.

## 8. Constraints

- Production stability first; no new dependency; no migration; no Supabase or Edge Function change.
- Thai-first copy; every new string goes through `t()` with English (coverage test).
- Mobile first; 44 px touch targets in Settings; existing tokens and components reused.

## 9. Verification

- Unit: theme resolution (each mode, OS change, blocked storage), boot script ↔ app agreement, contrast of every light
  token pair (§5), design-system rule (§7), Settings chips and reset.
- Build on the Vercel preview; CI typecheck, tests and build.
- Manual, in both themes, on the preview: Home, Heroes, Hero detail, Tier List, Counter, Combo, Draft, Matchup, Item Build,
  Game Data, Patch Notes, Game Analysis, Profile, Player profile, Guides, Notifications, Feed, Login / Register,
  Settings, Legal, What's New, Coach panel, a seasonal effect. Phone at 375 px first. Needs a browser or the owner's
  screenshots.

## 10. Rollout

- Version **1.5.0** (package.json, lock, `android/twa-manifest.json` → the PR runs the Android test build once), a
  What's New note, CHANGELOG, Design.md §0 rule 1 and §3.1–3.2 rewritten (light tokens, the exception list, the
  "no second styling path" rule), and `docs/V1.1.2-theme-fallback.md` marked superseded.
- No deploy, merge or PR without the owner's go-ahead.

## 11. Questions for the owner

1. **Existing players.** Everyone who visited before has `dark` saved, but it was written by the dark lock, not chosen.
   My pick: **everyone starts on System** (that is what "follow the device" means for returning players too); someone
   whose phone is in light mode will see the light theme after the update and can switch back in Settings. The What's
   New note says so. The alternative keeps all returning players on dark and applies System only to brand-new visitors.

## 12. Left to the builder

Exact light shadow values, the per-file fixes inside each §7 rule, seasonal-effect tweaks, the wording of the Settings
section and What's New note (Thai first, with English).
