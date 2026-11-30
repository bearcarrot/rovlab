# Bilingual UI (Thai / English): Design Spec (RoV LAB)

Repo: bearcarrot/rovlab · Branch: `1.4.0` (from `main` @ `250952c`, after PR #517) · Path: `docs/superpowers/specs/2026-11-29-bilingual-ui-design.md`
Status: **approved by the owner (2026-11-29); implemented on branch `1.4.0`** (see §10 for what changed on the way). Plan: `docs/superpowers/plans/2026-11-29-bilingual-ui.md`. Nothing deployed (the `ai-coach` change waits for an approved deploy), no migration.
The numbers below were measured on `main` @ `250952c` (2026-11-29), and the DB facts were read (read-only) from project `mttcdaiwuasnkqlxbeqs`.

## 1. Intent

A player asked: "is there an English language setting for the website?" Version 1.3.0 answered with a Settings note and
`translate="no"` on names, so browser translation works. Version 1.4.0 makes RoV LAB's **own interface** available in
English, so an English-speaking player can use every public tool without a browser translator.

RoV LAB stays a Thai-first site. Thai players are the main audience, and their experience (copy, speed, search
results) must not change.

## 2. Decisions made by the owner (2026-11-29)

| Topic | Decision |
|---|---|
| Scope | Translate **all of the UI**. **Game data is not translated** (see §4) |
| Theme switch (system / dark / light) | **Dropped** from 1.4.0. The site stays dark-only (Design.md §3.2) |
| First-visit language | **Option C**: Thai if the browser language is Thai **or** the device time zone is `Asia/Bangkok`, otherwise English. A visible TH/EN switch, and the choice is remembered on the device |
| URLs / SEO | **Option A**: same URLs for both languages. Search bots always get Thai. No `/en/` pages, no English search indexing |
| Implementation | **Approach 1**: the Thai text is the key (`t("ตั้งค่า")`). Thai users load zero extra bytes, and English packs load only for English users |

## 3. Goals, non-goals, anti-goals

**Goals**
- An English-speaking player can use every public feature end to end in English: navigation, buttons, labels, empty and
  error states, toasts, dialogs, aria labels, page titles, share images, and Coach AI answers.
- The Thai experience is byte-for-byte the same for Thai users: same copy, no extra download, same Google results.
- New Thai UI text cannot ship without an English translation: CI fails.

**Non-goals (1.4.0)**
- Translating game data in the database: `hero_abilities.description`, `items.passive`, `rune.description`,
  `enchantments.description`, `enchantment_trees.description`, `challenger_spells.description`, `heroes.description`,
  `hero_counters.reason`, `hero_synergies.reason`, `matchups.tips`, `tier_list_entries.reason`,
  `hero_balance_changes.reason`, `patches.notes`, `item_build_items.reason`, `item_build_rune.reason`. These show in
  Thai inside the English UI. Hero / item / spell / rune / enchantment names are already English.
- Translating content people write: announcements, comments, guides, Combo / Build / Tier List / Draft notes and titles,
  contact messages. These are shown as written.
- Admin pages (`src/pages/Admin*.tsx`, `src/features/admin/**`), which are owner-only. Shared components that admin pages
  also use still get translated.
- English search indexing, `/en/` URLs, `hreflang`.
- Text made on the server: `prerender-meta` HTML meta, `api/share-meta`, OG images (`api/share-image`, `api/hero-meta`),
  `public/sitemap.xml`, Supabase Auth e-mails, push-notification text, and error messages written inside Edge Functions
  (OCR, rank verification, avatar). These stay Thai. Known gap: an English user can see a Thai error from an Edge Function.
- The `index.html` boot screen fallback ("โหลดหน้าใหม่"). It sits in a CSP-hashed inline script, and people rarely see it.
- Light / system theme.

**Anti-goals (a failure even if it "works")**
- A Thai player in Thailand opens the site and gets English.
- Thai users download more JavaScript, or their first paint gets slower.
- Google indexes English text for Thai URLs (Thai search snippets turn English).
- Thai copy changes as a side effect of the refactor (wording, spacing, punctuation).
- English text breaks layouts at 375px (chips wrapping, truncated buttons, overflow).
- A half-English page: Thai UI strings left untranslated in English mode (game data excepted).

## 4. What exists today (measured)

- No i18n library. `<html lang="th">` and `og:locale th_TH` are set in `index.html`.
- There are **3,313 unique Thai strings** (string literals, template literals and JSX text) in **285 files** under `src/`.
  Without admin pages that is **2,462 unique strings**, about 213 KB of UTF-8 as keys.
- Many Thai strings live in module-level constants (`STRENGTH_LABEL`, `RANK_LABEL`, `ROLE_OPTIONS`, `FORMAT_LABEL`,
  `DISCLAIMER_TH`, …). Approach 1 keeps them: the display site wraps the value, `t(STRENGTH_LABEL[s])`.
- `toLocaleDateString("th-TH" …)` / `toLocaleString("th-TH")` appear at 37 places. `lib/timeAgo.ts` is Thai.
- Role labels come from the DB: `hero_roles.label` = ไฟท์เตอร์ / แอสแซสซิน / เมจ / แครี่ / แทงค์ / ซัพพอร์ต. Lane labels
  (`hero_lanes.label`) are already English: Slayer / Jungle / Mid / Abyssal / Roaming.
- Coach AI: the system prompt in `supabase/functions/ai-coach/prompt.ts` says "ตอบภาษาไทย" (answer in Thai). Quick Chat
  prompts are built on the client in Thai. The response cache key includes the system prompt and the prompt text.
- Routes are already lazy (`lazyNamed` in `src/App.tsx`). `src/main.tsx` imports `@/features/whatsNew/firstVisit` first
  (it snapshots localStorage to answer "has this browser used RoV LAB before?").
- Vite 6 has no explicit `build.target` (default `safari14`), so **top-level `await` is not available**. Do not rely on it.
- The CSP in `vercel.json` hashes every inline script in `index.html` (`tests/security/csp.test.ts`).
- 1.3.0 added a Settings section "ภาษา · Language" (Thai-only note + browser-translate steps), and `translate="no"` on
  standalone names (Design.md §8).

## 5. Approaches considered

1. **Thai text as the key** (`t("ตั้งค่า")`, `t("เอา {name} ออก", { name })`), with English packs keyed by the Thai string.
   **Chosen.** The Thai copy stays visible where it is used, so the owner and agents edit it in place. For Thai users
   `t()` returns the input: zero bytes and zero work. English packs load only for English users. Module-level Thai
   constants keep working. Trade-off: changing Thai wording orphans its English entry, so a source-scanning test is
   required (the repo already uses source-reading tests).
2. **Named keys** (`t.settings.title`, typed `th.ts` / `en.ts`). Strongest typing, but about 2,500 new key names, the
   Thai copy moves out of the components, a very large diff, and both languages ship together.
3. **i18next / react-i18next.** Standard, live switching, plurals. But it adds 2 dependencies (about 25 KB gzip) on
   every page, against the Lighthouse work (mobile 70 → 95), and module-level constants need rewriting into hooks.

For every approach, **switching language reloads the page.** That keeps module-level constants, memoised values,
document titles and caches simple, and it costs about a second for a rare action.

## 6. Design

### 6.1 Language resolution (`src/i18n/lang.ts`)

Resolved once per page load, synchronously, before React renders:

1. **Search bots → `th`.** Match the user-agent for crawlers and link-preview bots: Googlebot, Google-InspectionTool,
   AdsBot, bingbot, DuckDuckBot, YandexBot, Baiduspider, Applebot, facebookexternalhit, Twitterbot, LinkedInBot,
   Slackbot, Discordbot, TelegramBot, WhatsApp, Line, and generic `bot|crawler|spider`. This rule comes first, so a
   saved choice or a query parameter cannot give a bot English.
2. **Saved choice.** `localStorage["rovlab:settings:lang"]` is `"th"` or `"en"`. It is written only when the person
   picks a language. The detected result is never written.
3. **Detection (option C).** `th` if any of `navigator.languages` (fallback `navigator.language`) starts with `th`, or
   `Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Bangkok"`. Otherwise `en`. Wrap it in try/catch and
   fall back to `th`.

Export `lang: "th" | "en"` and `locale` (`"th-TH"` / `"en-GB"`).
- **My call:** use `en-GB` so dates read day-month-year like the Thai format. The year is C.E. (Thai stays B.E. as today).
- `firstVisit` snapshots storage before anything writes. The language key must not count as a "prior visit", so add
  `rovlab:settings:lang` to `IGNORED_KEYS` in `features/whatsNew/decide.ts`.
- Setting the language: `setLang(l)` writes the key, then `location.reload()`. On the same page, the reload keeps the
  path, query and scroll restoration the browser gives.
- After resolution, set `document.documentElement.lang = lang` from `main.tsx`. This is not an inline script, so the CSP
  does not change. In `en`, browsers stop offering "translate from Thai".

### 6.2 `t()` and the packs (`src/i18n/`)

```ts
t(th: string, vars?: Record<string, string | number>): string
```
- `th` mode: interpolate `{name}` placeholders into the Thai input and return it. Nothing is looked up.
- `en` mode: look up the loaded English map (key = exact Thai string, whitespace-normalised the same way the scanner
  does), then interpolate. **Missing entry → return the Thai** (never a blank, never the key name), and in dev only,
  `console.warn` once per string.
- English values may be a string or `(vars) => string`, for plurals ("1 hero" / "3 heroes").
- **Rule: never call `t()` at module scope.** Translation happens at render or call time. Module-level Thai constants
  stay Thai and are wrapped where they are shown. A test enforces this (§7).
- Strings that must stay Thai in English mode (Thai search aliases / `thaiName`, regexes, data keys, text sent to an
  API) are not wrapped. If the scanner flags one, mark it with `// i18n-ignore` on the line.
- **Template literals:** a Thai template literal with `${…}` becomes `t("เอา {name} ออก", { name })` with named
  placeholders. The scanner flags Thai template literals with substitutions outside `t()`.
- **Dynamic keys are fine:** `t(STRENGTH_LABEL[s])`. The coverage test checks every Thai literal in the source, wherever
  it is, so a constant's values must have English entries even though the call site is dynamic.
- **Rich text** (Thai with inline elements, e.g. a sentence containing a `<Link>`): builder's call. Either split it
  into separate `t()` pieces, or add a tiny `<T text="… {link} …" link={<Link …/>} />` helper. Do not use
  `dangerouslySetInnerHTML`.
- **Keep the Thai output identical.** Converting JSX text to `{t("…")}` changes whitespace rules (JSX collapses line
  breaks in text, and a string literal does not). The key must be the text exactly as it renders today, which is what
  the scanner's normalisation produces.
- **Services and caches:** if a service builds display text and caches it (`cached()` / persisted `ttlCache`), move
  the text to the display site instead of adding `lang` to cache keys. Cached data stays language-neutral.

**Packs.** English translations live in readable files keyed by the Thai text:
- `src/i18n/en/shell.ts`: AppShell, Header, Sidebar, MobileDrawer, BottomNav, Footer, shared `components/**`, `ui/**`,
  layout states, toasts, `timeAgo`, auth/notification contexts, Coach FAB, announcement popup, What's New. These are
  strings that can appear on any page.
- `src/i18n/en/<route>.ts`: one pack per lazy route (or per group of routes), with strings used only by that route and
  its features.

**Loading (English users only).**
- `main.tsx`: if `lang === "en"`, `await` the shell pack before `createRoot().render()`. This is a promise chain, not
  top-level await. Thai users render immediately, exactly as today.
- Route packs load **in parallel** with their route chunk. Extend `lazyNamed` so that in `en` it resolves after both the
  page module and the page pack, using the same `Suspense` fallback. No sequential extra request.
- **Budget:** the shell pack is at most 15 KB gzip. No route pack adds a request that waits on another one.
- If a pack fails to load, render anyway (Thai fallback per string). Never block the app.
- Builder's call: if packs go over budget, a build-time transform may replace the Thai keys in packs with a short hash
  of the Thai string (runtime `t()` hashes the same way). This is optional, and only when measured.

### 6.3 Language switch UI

> Superseded in 1.5.2 (owner's call): the header switch is removed; the language is changed only in Settings.

- **Header:** a compact button left of `RankToggle`, at least 44×44 px. It shows the *other* language: `EN` in Thai
  mode, `TH` in English mode. Its aria-label is "Switch to English" / "เปลี่ยนเป็นภาษาไทย", and it carries
  `translate="no"`. Tapping it calls `setLang()`, which reloads the page.
- **Settings:** replace the 1.3.0 "ภาษา · Language" note with a real selector: two `FilterChip`s, "ไทย" / "English".
  Keep a one-line English hint under it.
- The builder checks the Header at 375px with every item present (☰, RankToggle, NotificationBell, avatar). If it
  overflows, the fallback is the MobileDrawer header (next to the logo). Report which one was used.

```
375px header (Thai mode):  [☰]  ······  [EN] [ทุกแรงก์ ▾] [🔔] [◯]
```

### 6.4 What gets wrapped

Everything user-visible in `src/` outside the admin exclusion:
- JSX text, `aria-label`, `title`, `placeholder`, `alt` (except `alt=""`).
- Toasts, `ErrorState` / `EmptyState` text, `ConfirmDialog` text, `throw new Error("…")` messages that reach the UI.
- `RouteMeta` titles and descriptions on the client (`document.title`). The prerendered HTML meta stays Thai (§3).
- Share images: `lib/share-image/*` text (`DISCLAIMER_TH`, `CREDIT_TH`, labels) follows `lang` when drawn.
- What's New notes (`features/whatsNew/releases.ts`): every release gets English text. Existing notes get translated.
- Legal pages (5): translated, with a line at the top: "This is a translation. The Thai version is the official one."
- Dates and numbers: replace hard-coded `"th-TH"` with `locale` from `src/i18n` (a small `formatDate` helper is fine).
  `timeAgo()` gets English.
- **Role labels:** in `en`, `useFilterLabels().roleLabel` and `RoleFilterRow` use an English map by role code (fighter →
  Fighter, assassin → Assassin, mage → Mage, carry → Carry, tank → Tank, support → Support), not `hero_roles.label`.
  Lane labels stay as stored (already English). No DB change.

### 6.5 English copy style

- Short, plain, friendly gamer English, and mobile-first like the Thai copy. No hype, no "guaranteed", no "100%" (same
  guardrails as Design.md §8).
- Terms: Draft Assistant, Ban, Pick, Global BP, Counter Pick, Combo, Matchup, Tier List, Item Build, Game Data (คลังข้อมูลเกม),
  Patch Notes, Win Rate / Pick Rate / Ban Rate, rank buckets "All ranks" / "Commander+" / "Pro", early / mid / late
  game, Coach AI, Supporter (ผู้สนับสนุน), Verified.
- Toast patterns: success "Saved" / "Link copied", failure "Couldn't save: …".
- Names keep `translate="no"` (1.3.0) in both modes.

### 6.6 Coach AI

- The client sends `lang` with each `ai-coach` request.
- `ai-coach` accepts `lang: "th" | "en"` (default `"th"`, so old clients don't change). For `en`, append a final system
  rule: answer entirely in natural English, keep hero / item / skill names exactly as given, and translate the Thai
  terms rules (CC wording etc.) to their English equivalents. `lang` goes into the response cache key.
- Quick Chat button labels follow `t()`. **My call:** prompt text sent to the model also uses `t()`, so the user's own
  message bubble is in their language.
- Context data (skill descriptions etc.) stays Thai. The model translates as it explains.
- **This changes an Edge Function. Deploying it needs the owner's explicit approval** (no auto-deploy). Until it is
  deployed, English users get Thai Coach answers. Nothing breaks.

### 6.7 Unchanged

DB schema, RLS, RPCs, `/api/sb` proxy and caches, R2 assets, service worker, the Android TWA (it reads the same site),
SEO files, CSP, and the Thai copy itself.

## 7. Verification

**New tests** (`node:test`, reading source with the `typescript` devDependency's AST, like the existing source tests):
1. **Coverage:** every Thai string in scope (§6.4, admin excluded, `// i18n-ignore` lines and comments skipped) has an
   English entry in some pack. Fails with the file, line and string.
2. **Pack placement:** a string used outside its route's files is in `shell.ts`, and a route-only string is in that
   route's pack or `shell.ts`.
3. **Stale entries:** English entries whose Thai key no longer appears in the source fail the test, so removed or edited
   Thai copy doesn't leave dead translations.
4. **No module-scope `t()`.**
5. **Language resolution:** bot user-agents → th (even with a saved `en`), saved choice, browser `th-TH` → th,
   `en-US` + `Asia/Bangkok` → th, `en-US` + `America/New_York` → en, storage throwing → th.
6. **`t()`:** th passthrough with vars, en lookup, missing → Thai, function values, whitespace normalisation.
7. What's New: every release has English text. Keep the existing test that the newest note matches the `package.json`
   version.

**Manual / measured** (in the final report):
- Thai mode: first-load JS bytes and request count on Home are unchanged against `main` (Network tab or build stats).
- English mode: shell pack size (gzip), and that route packs load in parallel with the route chunk.
- Every public page at 375px / 768px / 1024px in English: no overflow, chips don't wrap badly.
- Googlebot user-agent → Thai, even with a saved `en`.
- `npm run typecheck`, `npm test`, `npx vite build` pass.

## 8. Rollout

- Branch `1.4.0`. `package.json` → `1.4.0`, `CHANGELOG.md`, a What's New note (Thai + English), Design.md §8 rewritten
  for bilingual copy (English style, terms table with an English column, the `t()` rules).
- Commit in order: (1) i18n core + resolution + switch + tests, (2) shell and shared components, (3) public routes:
  Home, Tier List, Hero Detail, Heroes, Draft Assistant, Counter Pick, Matchup, Combo, Item Build, Build detail/editor,
  Stats, Game Data, Patch Notes, Learn, (4) account routes: Login, Register, password pages, Profile, players and
  handles, Matches (Game Analysis), Favorites, Notifications, Feed, Settings, Guides, Contact, Discord link,
  (5) Legal + What's New, (6) the Coach AI client side and the `ai-coach` change (deploy held for approval).
- Push to `1.4.0` as work goes. **Open the PR only when everything is done** (CI minutes are limited). No merge, no
  deploy, no Edge Function deploy without the owner.

## 9. Left to the builder

- The exact bot user-agent regex, as long as it covers §6.1's list.
- Pack boundaries (route vs group of routes) within the §6.2 budget.
- Whether to add build-time key hashing (only if measured over budget).
- English wording, within §6.5.
- The final Header placement after the 375px check (§6.3).
- Whether `public/offline.html` gets one English line (needs a service-worker `VERSION` bump if it changes).

## 10. As built (1.4.0, 2026-11-29)

Where the implementation differs from the sections above, or settles something they left open:

- **Resolution order** (§6.1): bots → `?lang=` → saved choice → detection. `?lang=th|en` is read once, removed from the
  address bar with `history.replaceState`, and saved when storage works. `setLang` uses it when storage throws, so the
  switch still works in a private window.
- **LINE** (§6.1): `Line/` is not in the bot list. LINE's in-app browser sends `Line/x` for real people (many Thai users
  open links there); LINE's link preview already matches the generic patterns.
- **`t()` signature** (§6.2): `t(th, vars?, ctx?)`. `vars` is `Record<string, unknown>` (values go through `String()`,
  as the template literals did); `ctx` disambiguates the same Thai with different English, stored as `"ctx::thai"`.
  `localeOf(lang)` sits next to `locale` for code that takes an explicit language.
- **Key hashing** (§6.2): built, because the shell pack measured 27.84 kB gzip. Production packs ship `hashKey(thai)`
  (FNV-1a 32-bit, base36) as keys via a build-only Vite plugin (`scripts/i18n-hash-keys.ts`); dev and tests keep the
  Thai keys and hash them on registration. A test checks the transform on every pack and that no keys collide.
- **Budgets, measured on Vercel builds** (`main` 250952c vs `1.4.0` 892491b, Vite gzip sizes):
  - Shell pack **17.41 kB** gzip in 1.4.0, over the 15 KB budget. After 1.4.0 the split below was done (owner's call, 2026-11-30): shell 13.12 kB gzip (Vercel build of 0319e53), common ~5.1 kB (estimated). The next step, if wanted, is a boot pack (strings the
    first render can show) plus a "common" pack for strings shared only by lazy routes, loaded in parallel with the
    route pack: estimated ~13 KB for the boot pack.
  - Thai mode: Home's entry chunk **+1.51 kB** gzip and no extra request (not strictly "unchanged"); all JS chunks
    together **+5.38 kB**, the `t()` wrappers spread over the route chunks. English packs total 52.88 kB gzip.
- **Breadcrumbs** (`PageNav`) translate their labels at render; crumb labels in `App.tsx` stay Thai data.
- **Unreached files**: Thai in files the app can't reach from `main.tsx` or a route (admin-only services, unused
  components, the maintenance page whose gate is not mounted) has no English yet. The coverage test reports the count.

