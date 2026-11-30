# Light theme and theme switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a light theme (palette B) and a System / Dark / Light switch, default System, without changing the dark theme.

**Architecture:** One token swap: `[data-theme="light"]` in `src/index.css` re-points the existing CSS variables. A theme
module resolves the mode (saved choice or `prefers-color-scheme`) and applies it; `index.html` does the same before first
paint. An audit removes the color assumptions that bypass tokens, and a design-system test keeps them out.

**Tech Stack:** React 18, TypeScript, Tailwind (token colors via `rgb(var(--x) / <alpha-value>)`), node:test.

**Spec:** `docs/superpowers/specs/2026-11-30-light-theme-design.md`

## Global Constraints

- Dark theme pixels unchanged: every dark token value stays exactly as in `src/index.css` @ `0715893`.
- Setting key `rovlab:settings:theme-mode` = `system` | `dark` | `light`, default `system`; the old key `rovlab:settings:theme` is ignored (and removed on reset).
- Light token values exactly as spec §5; each text token ≥ 4.6:1 on `--bg`, `--bg-surface`, `--bg-raised` and its own `/10` tint over `--bg-surface`; `--accent-fg` on `--accent` ≥ 4.6:1.
- `theme-color`: `#0A0B0E` dark, `#F2F4F7` light. PWA manifest and Android colors unchanged.
- No `dark:` / `light:` Tailwind variants in components. No new dependency, no migration, no Edge Function change.
- New UI text through `t()` with English in the right pack (coverage test).

## Review Focus

1. Light text or icons on white: any `text-white` / white icon left on a token surface in light.
2. Flash of the wrong theme on first paint (boot script and app disagree, or the class `dark` lingers in light).
3. System mode not following an OS change while the page is open, or following it after the player picked Dark/Light.
4. Storage blocked (private mode): must resolve to System and not throw.
5. Dark theme regressions from shared fixes (a token swap that changes a dark value).

---

### Task 1: Theme mode core and boot script

**Files:** Modify `src/features/settings/preferences.ts`, `index.html`, `src/features/whatsNew/decide.ts`. Test: `tests/settings/theme.test.ts`.

**Interfaces — Produces:** `type ThemeMode = "system" | "dark" | "light"`, `type ResolvedTheme = "dark" | "light"`,
`THEME_MODE_KEY`, `readThemeMode(): ThemeMode`, `resolveTheme(mode: ThemeMode, prefersLight: boolean): ResolvedTheme`,
`themeColor(theme: ResolvedTheme): string`, `setThemeMode(mode: ThemeMode): void`, `syncThemePreference(): void`
(applies and, while mode is `system`, follows OS changes), `THEME_CHANGE_EVENT` unchanged.

- [ ] Tests first: resolve table (3 modes × prefersLight), `readThemeMode` with missing / bad / blocked storage → `system`,
  old key ignored, `themeColor` values, and the `index.html` boot script run in `node:vm` with a fake `document` /
  `localStorage` / `matchMedia` gives the same `data-theme`, `dark` class, `color-scheme` and `theme-color` as the module for
  every combination. Watch them fail.
- [ ] Implement; boot script: read the new key, resolve, set attributes; no longer writes any key.
- [ ] What's New ignored keys: add `rovlab:settings:theme-mode` (keep the old key).
- [ ] Run `node --test tests/settings/theme.test.ts tests/whatsNew/*.test.ts` → pass. Commit.

### Task 2: Light tokens and contrast

**Files:** Modify `src/index.css`, `tailwind.config.ts`. Test: `tests/ui/lightTheme.test.ts`.

- [ ] Test first: parse `:root` and `[data-theme="light"]` blocks in `src/index.css`; dark values equal the §5 dark column;
  light values equal the §5 light column; contrast rules from Global Constraints; `color-scheme: light` in the light block;
  `shadow-card` reads `var(--shadow-card)`. Watch it fail.
- [ ] Add the light block and the `--shadow-card` token (dark value = today's literal). Run the test → pass. Commit.

### Task 3: Settings theme section

**Files:** Modify `src/pages/Settings.tsx`, `src/i18n/en/misc.ts` (or the pack the coverage test names). Test: extend `tests/i18n/switch.test.ts` or new `tests/settings/themeSettings.test.ts`.

- [ ] Test first: a "ธีม" section with chips ตามระบบ / มืด / สว่าง calling `setThemeMode("system" | "dark" | "light")`,
  the selected chip from `readThemeMode()`, live update on `THEME_CHANGE_EVENT`; reset returns to system. Watch it fail.
- [ ] Implement with the existing `FilterChip` / `Section` pattern; English entries. Run coverage + test. Commit.

### Task 4: Monochrome Role / Lane icons

**Files:** Modify `src/components/FilterIcon.tsx`, `src/index.css`. Test: `tests/ui/lightTheme.test.ts`.

- [ ] Test first: `FilterIcon`'s `<img>` carries class `icon-mono`; the CSS has `[data-theme="light"] .icon-mono { filter: invert(1) }`
  and no dark rule. Watch it fail. Implement. Commit.

### Task 5: Audit

**Files:** the files the spec §7 scan lists (63 non-admin files); test `tests/ui/designSystem.test.ts`.

- [ ] Test first: raw `(text|bg|border|ring|from|to|via|fill|stroke)-(white|black)` utilities, `#hex` and `rgb(a)(` literals in
  `src/**/*.tsx|css` (admin, share-image, i18n excluded) are allowed only in files on `REVIEWED_COLOR_FILES`, each with the
  §7 rule that allows it. Start the list with the files whose colors are legitimate (brand, data, image text, backdrops,
  canvas); watch the test fail for the rest.
- [ ] Fix each failing file by its §7 rule (tokens for surfaces/text, `--shadow-card`, filters only in dark for logos);
  dark rendering must not change. Re-run until green. Commit in groups (layout/ui, pages, features).
- [ ] Seasonal CSS: light-only overrides where an effect relies on a dark backdrop.

### Task 6: Release and docs

**Files:** `package.json`, `package-lock.json`, `android/twa-manifest.json` (versionCode +1), `src/features/whatsNew/releases.ts`
(+ English), `CHANGELOG.md`, `docs/Design.md` (§0 rule 1, §3.1 light column, §3.2 rewrite), `docs/V1.1.2-theme-fallback.md`
(superseded note), spec status.

- [ ] Bump to 1.5.0; What's New: Thai "เพิ่มธีมสว่าง ตั้งต้นตามระบบของเครื่อง เปลี่ยนได้ในหน้าตั้งค่า" with English
  "Light theme is here. It follows your device; change it in Settings." `npm test` → only the known aiReal failure. Commit, push.

### Task 7: Verify

- [ ] Vercel preview build succeeds; CI on the PR.
- [ ] Manual pass in both themes per spec §9 (browser or the owner's screenshots); fix what it finds with a test where one fits.
