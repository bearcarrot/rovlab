# Bilingual UI (TH / EN) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** RoV LAB's own UI can be used in English. Thai stays the default for Thai players, and game data stays Thai.

**Architecture:** `t("ไทย")` returns the Thai input unchanged in Thai mode. In English mode it looks the Thai string up
in English packs (`src/i18n/en/<pack>.ts`), loaded only for English users: the shell pack before first render, and
route packs in parallel with their lazy route chunk. The language is resolved once per page load (bots → th, `?lang`,
saved choice, then browser language / `Asia/Bangkok`). Switching reloads the page. Source-reading tests (TypeScript AST)
enforce that every Thai UI string has an English entry in the right pack.

**Tech Stack:** React 18, TypeScript (strict), Vite 6 (`import.meta.glob`), React Router 7, `node:test` with
`--experimental-strip-types`, the `typescript` devDependency (AST), Supabase Edge Function (Deno) for Coach AI.

**Spec:** `docs/superpowers/specs/2026-11-29-bilingual-ui-design.md` (approved by the owner 2026-11-29). Read it first.

## Global Constraints

- Branch `1.4.0`. Push after every task. **Do not open a PR until Task 15 is done.** No merge, no deploy, no Edge Function deploy.
- No new dependencies. No DB migration. No CSP / `vercel.json` / `index.html` inline-script change.
- Thai output must stay identical: in `th`, `t(x)` returns `x` (after `{var}` interpolation only).
- English packs are never requested in Thai mode. Total JS growth in Thai mode ≤ 4 KB gzip (the `t()` runtime plus call wrappers). Measured in Task 15.
- Shell pack (`src/i18n/en/shell.ts` chunk) ≤ 15 KB gzip. Route packs load in parallel with their route chunk, never after it.
- `t()` is never called at module scope.
- Out of scope (stay Thai, never wrapped): admin (`src/pages/Admin*.tsx`, `src/features/admin/**`), mock data (`src/data/**`), DB game data, user-written content, server-made text (Edge Functions, `api/*`, prerender, sitemap, e-mails, push).
- Modules imported by `tests/**` (find them with `grep -rl "src/<path>" tests`) must import i18n by relative path with the `.ts` extension (`../../i18n/t.ts`), never `@/i18n`. Node cannot resolve `@/`.
- `src/i18n/lang.ts`, `t.ts` and `packs.ts` use only relative `.ts` imports and no Vite-only APIs (they are imported by node tests).
- Lane labels stay as stored (Slayer / Jungle / Mid / Abyssal / Roaming). Role labels in `en`: fighter → Fighter, assassin → Assassin, mage → Mage, carry → Carry, tank → Tank, support → Support.
- Locales: `th` → `"th-TH"` (B.E. years, as today), `en` → `"en-GB"`.
- English copy follows spec §6.5 (short, plain gamer English, the terms list, "Saved" / "Couldn't save: …" toasts, no hype). Names keep `translate="no"`.
- Verification per task: `npm test`. Before the PR (Task 15): `npm run typecheck`, `npm test`, `npx vite build`. If `node_modules` is missing, run `npm ci`. In a session without npm network, link a local TypeScript for the AST tests (`ln -s /opt/node-tools/node_modules/typescript node_modules/typescript`), never commit it, and say in the report that typecheck/build are left to CI.

## Review Focus

1. **One Thai string, two meanings** (e.g. "ทั้งหมด" = "All" on a filter chip, "Total" in a stats row). The person expects the correct English in each place. → `t(th, vars, ctx)` with context keys `"<ctx>::<thai>"` (Task 1 test `ctx entry wins, falls back to plain entry`; Task 3 scanner reads the 3rd argument).
2. **Storage blocked** (Safari private mode, storage disabled). Tapping TH/EN must still switch the language for the visit. → `setLang` falls back to `?lang=` and boot strips it after reading (Task 1 tests `param beats saved`, `setLang falls back to ?lang when storage throws`).
3. **An English pack fails to load** (offline, CDN error). The app must still render, with Thai fallback per string, and never a blank screen. → `loadPacks` never rejects (Task 2 test `loadPacks resolves when a loader rejects`).
4. **Coach AI cache across languages.** A Thai answer must never be served to an English request, or the other way round. → the system prompt depends on `lang`, and the cache key uses that prompt (Task 14 tests).
5. **Long English labels at 375px** in the BottomNav and filter chips. They must fit without wrapping. → Task 6 test: English values for the BottomNav labels are ≤ 10 characters. Final manual pass at 375px in Task 15.

---

### Task 1: i18n core: language resolution and `t()`

**Files:**
- Create: `src/i18n/lang.ts`, `src/i18n/t.ts`, `src/i18n/packs.ts`
- Modify: `src/features/whatsNew/decide.ts:8` (`IGNORED_KEYS`)
- Test: `tests/i18n/lang.test.ts`, `tests/i18n/t.test.ts`, `tests/whatsNew/decide.test.ts` (add one case)

**Interfaces:**
- Produces (`src/i18n/lang.ts`):
  - `type Lang = "th" | "en"`
  - `const LANG_KEY = "rovlab:settings:lang"`
  - `function isBot(ua: string): boolean`
  - `function resolveLang(env: { ua: string; param: string | null; saved: string | null; languages: readonly string[]; timeZone: string | undefined }): Lang`. Order: `isBot(ua)` → `"th"`, then `param` (`"th"`/`"en"`), then `saved`, then `languages.some(l => l.toLowerCase().startsWith("th"))` or `timeZone === "Asia/Bangkok"` → `"th"`, else `"en"`.
  - `const lang: Lang`: resolved at import from the browser. In browser code, read `?lang` and remove it with `history.replaceState` (keep the rest of the URL). If it is valid, also try to save it. Everything is in try/catch, and the fallback is `"th"`. With no `window` (node) it is `"th"`.
  - `const locale: "th-TH" | "en-GB"`
  - `function setLang(next: Lang, deps?: { storage?: Pick<Storage,"setItem">; location?: Pick<Location,"reload"|"replace"|"href"> }): void`. Try `storage.setItem(LANG_KEY, next)` then `location.reload()`. If it throws, `location.replace(href with lang=<next> set)`.
- Produces (`src/i18n/t.ts`):
  - `type Vars = Record<string, string | number>`, `type EnValue = string | ((vars: Vars) => string)`, `type Pack = Record<string, EnValue>`
  - `function normalizeKey(s: string): string`: collapse `/\s+/g` to `" "`, then trim.
  - `function packKey(th: string, ctx?: string): string`: `ctx ? \`${ctx}::${normalizeKey(th)}\` : normalizeKey(th)`
  - `function interpolate(s: string, vars?: Vars): string`: replace `{name}` with `String(vars[name])`. Leave unknown placeholders as they are.
  - `function registerPack(p: Pack): void` merges into one module-level `Map`. `function _resetPacks(): void` is for tests.
  - `function translate(lng: Lang, th: string, vars?: Vars, ctx?: string): string`. `th` → `interpolate(th, vars)`. `en` → the entry for `packKey(th, ctx)`, else `packKey(th)`, else Thai. Function values get `vars ?? {}`. Then interpolate. Missing entries `console.warn` once per key only when `import.meta.env?.DEV`.
  - `function t(th: string, vars?: Vars, ctx?: string): string` = `translate(lang, th, vars, ctx)`
- Produces (`src/i18n/packs.ts`): `const PACK_NAMES = ["shell","heroes","tierlist","counter","combo","draft","matchup","build","gamedata","matches","profile","auth","stats","learn","feed","legal","misc"] as const; type PackName = typeof PACK_NAMES[number]`

- [ ] **Step 1: Write failing tests** in `tests/i18n/lang.test.ts`:
  - `bots always get Thai`: `resolveLang({ ua: "Mozilla/5.0 (compatible; Googlebot/2.1)", param: "en", saved: "en", languages: ["en-US"], timeZone: "America/New_York" })` → `"th"`. Repeat for `facebookexternalhit/1.1`, `Line/13.0`, `Discordbot/2.0`, `Twitterbot/1.0`, `bingbot`.
  - `param beats saved`: param `"th"`, saved `"en"` → `"th"`. Invalid param `"fr"` is ignored.
  - `saved beats detection`: saved `"en"`, languages `["th-TH"]` → `"en"`.
  - `Thai browser → th`: languages `["th-TH","en"]`, tz `"Europe/London"` → `"th"`.
  - `Bangkok time zone → th`: languages `["en-US"]`, tz `"Asia/Bangkok"` → `"th"`.
  - `elsewhere → en`: languages `["en-US"]`, tz `"America/New_York"` → `"en"`.
  - `setLang saves and reloads`: the fake storage receives `("rovlab:settings:lang","en")`, and `reload` is called once.
  - `setLang falls back to ?lang when storage throws`: storage throws, href `https://rovlab.app/heroes?rank=high` → `replace("https://rovlab.app/heroes?rank=high&lang=en")`, and `reload` is not called.
  - `node import gives Thai`: `lang === "th"`, `locale === "th-TH"`.

  In `tests/i18n/t.test.ts` (`_resetPacks()` before each):
  - `th passthrough`: `translate("th","เอา {name} ออก",{name:"Valhein"})` → `"เอา Valhein ออก"`. Unknown placeholder: `translate("th","{x} ตัว")` → `"{x} ตัว"`.
  - `en lookup + interpolation`: register `{ "เอา {name} ออก": "Remove {name}" }` → `"Remove Valhein"`.
  - `missing → Thai`: `translate("en","ไม่มีในแพ็ก")` → `"ไม่มีในแพ็ก"`.
  - `function values`: `{ "{n} ฮีโร่": ({n}) => \`${n} hero${n === 1 ? "" : "es"}\` }` → n=1 `"1 hero"`, n=3 `"3 heroes"`.
  - `whitespace normalisation`: register `"ดู ทั้งหมด"`. Lookup of `"  ดู\n   ทั้งหมด "` finds it.
  - `ctx entry wins, falls back to plain entry`: register `{ "ทั้งหมด": "All", "total::ทั้งหมด": "Total" }` → ctx `"total"` → `"Total"`, ctx `"other"` → `"All"`, no ctx → `"All"`.

  In `tests/whatsNew/decide.test.ts`: `language choice alone is not a prior visit`: `hasPriorVisit(["rovlab:settings:lang"])` → `false`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/i18n/lang.test.ts tests/i18n/t.test.ts tests/whatsNew/decide.test.ts`. Expected: FAIL (modules not found, decide case fails).
- [ ] **Step 3: Implement** `lang.ts`, `t.ts`, `packs.ts` per the Interfaces. Add `LANG_KEY`'s literal to `IGNORED_KEYS` in `decide.ts`. Keep `decide.ts` free of new imports (it must stay dependency-free for `firstVisit`). Bot regex: `/bot|crawler|spider|crawl|slurp|facebookexternalhit|Google-InspectionTool|AdsBot|Applebot|Twitterbot|LinkedInBot|Slackbot|Discordbot|TelegramBot|WhatsApp|\bLine\//i`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npm test`. Expected: no new failures.
- [ ] **Step 5: Commit and push** `feat(i18n): language resolution and t() core`

### Task 2: Boot wiring, route packs, empty pack files

**Files:**
- Create: `src/i18n/index.ts`, `src/i18n/en/{shell,heroes,tierlist,counter,combo,draft,matchup,build,gamedata,matches,profile,auth,stats,learn,feed,legal,misc}.ts`
- Modify: `src/main.tsx`, `src/App.tsx:14-17` and every `lazyNamed(...)` call
- Test: `tests/i18n/boot.test.ts`, `tests/i18n/routes.test.ts`

**Interfaces:**
- Consumes: Task 1 (`lang`, `registerPack`, `PackName`, `Pack`).
- Produces (`src/i18n/index.ts`): re-exports `lang, locale, setLang, LANG_KEY, t, type Lang`. Also:
  - `function loadPacks(names: PackName[], loaders?: Record<string, () => Promise<{ default: Pack }>>, lng: Lang = lang): Promise<void>`. When `lng` is `th` (or the list is empty) it resolves at once. Otherwise it loads the named packs in parallel, registers each one that succeeds, and **never rejects**. The default `loaders` = `import.meta.glob("./en/*.ts")` keyed by file stem.
  - Pack files: `import type { Pack } from "../t.ts"; const pack: Pack = {}; export default pack;`
- Produces (`src/App.tsx`): `lazyNamed(load, name, pack?: PackName)`. In `en` it resolves after `Promise.all([load(), loadPacks(pack ? [pack] : [])])`.

Route → pack: Heroes, HeroDetail → `heroes` · TierList → `tierlist` · CounterPick → `counter` · Combos → `combo` ·
DraftAssistant → `draft` · Matchup → `matchup` · ItemBuild, BuildDetail, BuildEditor → `build` · GameData,
GameDataDetail, PatchNotes → `gamedata` · Matches → `matches` · Profile, PlayerProfile, UserByHandle, Favorites →
`profile` · Login, Register, ForgotPassword, ResetPassword → `auth` · Stats → `stats` · Learn, GuideDetail,
GuideEditor, MyGuides → `learn` · Feed, Notifications → `feed` · PrivacyPolicy, TermsOfUse, Disclaimer, DataSources,
CommunityGuidelines → `legal` · Contact, DiscordLink, Settings, NotFound → `misc` · AdminHub → none.

- [ ] **Step 1: Write failing tests.**
  - `tests/i18n/boot.test.ts`: `loadPacks resolves when a loader rejects`: loaders `{ shell: () => Promise.reject(new Error("offline")), heroes: async () => ({ default: { "ก": "A" } }) }` with `lng = "en"` → resolves, and afterwards `translate("en","ก")` → `"A"`. `loadPacks in Thai mode requests nothing`: with `lng = "th"` (and with the default `lang`, which is `"th"` in node) a spy loader is never called. Import `loadPacks` from a node-safe module: put it in `src/i18n/loadPacks.ts` (no `import.meta.glob`), and let `index.ts` pass the glob in.
  - `tests/i18n/routes.test.ts` (reads `src/App.tsx` as text): every `lazyNamed(` call except `AdminHub` has a third argument from `PACK_NAMES`; the mapping matches the table above; every `PACK_NAMES` entry has `src/i18n/en/<name>.ts`; there are no other files in `src/i18n/en/`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/i18n/boot.test.ts tests/i18n/routes.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `main.tsx`: keep `import "@/features/whatsNew/firstVisit"` as the first import, then import `{ lang, loadPacks }` from `@/i18n`. Set `document.documentElement.lang = lang`. Wrap the existing `createRoot(...).render(...)` in `render()`, and call `lang === "en" ? loadPacks(["shell"]).then(render) : render()` (no top-level await). Keep `initAndroidApp()` before render and `registerServiceWorker()` after it. `App.tsx`: add the third argument per the table.
- [ ] **Step 4: Run** the tests, then `npm test`. Expected: PASS, no new failures.
- [ ] **Step 5: Commit and push** `feat(i18n): boot loads English packs; routes load their pack in parallel`

### Task 3: Source scanner and coverage guard

**Files:**
- Create: `tests/i18n/scan.ts`, `tests/i18n/migrated.ts`, `tests/i18n/coverage.test.ts`, `scripts/i18n-report.ts`
- Test: `tests/i18n/scan.test.ts` (fixtures under `tests/i18n/fixtures/`)

**Interfaces:**
- Consumes: `normalizeKey`, `packKey` (Task 1), `PACK_NAMES` (Task 1), the route → pack table in `src/App.tsx` (Task 2).
- Produces (`tests/i18n/scan.ts`):
  - `type ThaiString = { file: string; line: number; key: string; kind: "literal" | "t-arg" | "jsx-text" | "jsx-attr" | "template" }`
  - `function scanFile(path: string, source: string): { strings: ThaiString[]; moduleScopeT: number[] }`
  - `function inScope(path: string): boolean`: `src/**/*.{ts,tsx}` minus `src/i18n/**`, `src/pages/Admin*.tsx`, `src/features/admin/**`, `src/data/**`, `*.d.ts`
  - `function packOwners(root: string, opts?: { app?: string; main?: string }): Map<string, string>`: the file → pack-name map (algorithm below). Defaults are `src/App.tsx` and `src/main.tsx`
  - `function readPacks(root: string): Promise<Map<string, Pack>>`: imports `src/i18n/en/*.ts` (named `readPacks`, not `loadPacks`, so it can't be confused with the runtime loader)
- Produces (`tests/i18n/migrated.ts`): `export const MIGRATED: string[] = []` (path prefixes; later tasks append; Task 15 sets `["src/"]`)

Scanner rules (TypeScript AST via `import ts from "typescript"`):
- Thai = `/[฀-๿]/`. Skip any node whose source line contains `i18n-ignore`.
- `StringLiteral` / `NoSubstitutionTemplateLiteral` with Thai → `key = normalizeKey(text)`. Kind `t-arg` when it is the first argument of a call to `t`, and then a string-literal third argument makes `key = packKey(text, ctx)`. Kind `jsx-attr` when it is a `JsxAttribute` initializer. Otherwise `literal`. Skip literals that are module specifiers or property-assignment names.
- `JsxText` with Thai → `jsx-text`. `TemplateExpression` with Thai outside a `t()` call → `template`.
- `moduleScopeT`: lines of `t(...)` calls not inside any function, arrow function, method or class body.

Owners algorithm (`packOwners`):
1. Parse imports in every `src/**/*.{ts,tsx}`: static `import`/`export … from` and `import("…")`. Resolve `@/x` → `src/x`, and relative paths, trying `.ts`, `.tsx`, `/index.ts`, `/index.tsx`. Ignore packages.
2. Route roots = the page modules in the `lazyNamed` calls of `src/App.tsx`, each with its pack name (skip AdminHub).
3. For each pack: walk static and dynamic imports from its roots, without entering other route roots. Every reached file gets that pack as an owner.
4. Shell walk: from `src/main.tsx`, static and dynamic imports, without entering route roots. Reached files get `shell` as an owner.
5. A file with exactly one owner, and that owner not `shell`, → that pack. Any other reached file → `shell`. Unreached files are not in the map (the coverage test skips them and prints their count).

`coverage.test.ts` tests:
- `migrated files have no raw Thai UI`: for files matching `MIGRATED` prefixes and `inScope`, no `jsx-text`, `jsx-attr` or `template` strings, and `moduleScopeT` is empty. The message lists `file:line key`.
- `every Thai string in migrated files has English in its pack`: the key exists in `packs[owner]` or `packs.shell`.
- `no stale English entries`: every key in every pack equals some scanned key (all in-scope files, migrated or not).
- `entries sit in the right pack`: a key found only in files owned by pack P must not be in a different non-shell pack. A key used by files of 2+ packs must be in `shell`.
- `no key in two packs`.
- `scripts/i18n-report.ts [prefix]` prints missing keys grouped by target pack, as ready-to-paste `"<key>": "",` lines. Run it with `node --experimental-strip-types scripts/i18n-report.ts src/features/draft`.

- [ ] **Step 1: Write failing `tests/i18n/scan.test.ts`** against fixtures: `fixture.tsx` with `<p>สวัสดี</p>` → one `jsx-text` key `"สวัสดี"`; `aria-label="เปิดเมนู"` → `jsx-attr`; `` `เอา ${x} ออก` `` → `template`; `t("ทั้งหมด", undefined, "total")` → `t-arg` key `"total::ทั้งหมด"`; `const L = t("ก")` at top level → `moduleScopeT` has its line; a line with `// i18n-ignore` → nothing. A tiny fixture import graph (`main.tsx` → `a.ts`; route roots `r1.tsx` → `b.ts`, `r2.tsx` → `b.ts`, `r1.tsx` → `c.ts`) → `a`=shell, `b`=shell, `c`=r1's pack. Call `packOwners(fixtureRoot, { app: "App.tsx", main: "main.tsx" })`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/i18n/scan.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `scan.ts`, `migrated.ts`, `coverage.test.ts`, `scripts/i18n-report.ts`.
- [ ] **Step 4: Run** `node --experimental-strip-types --test tests/i18n/`. Expected: PASS (`MIGRATED` is empty, and the packs are empty). Run the report on `src/` and note the total (about 2,460) in the commit message.
- [ ] **Step 5: Commit and push** `test(i18n): source scanner, coverage guard and report script`

### Task 4: Language switch (Header and Settings)

**Files:**
- Create: `src/components/layout/LanguageToggle.tsx`
- Modify: `src/components/layout/Header.tsx` (before `<RankToggle />`), `src/pages/Settings.tsx` (replace the 1.3.0 "ภาษา · Language" section)
- Test: `tests/i18n/switch.test.ts`

**Interfaces:**
- Consumes: `lang`, `setLang`, `t` (`@/i18n`).
- Produces: `function LanguageToggle(): JSX.Element`.

- [ ] **Step 1: Write a failing source test** `tests/i18n/switch.test.ts`: `Header.tsx` renders `<LanguageToggle` before `<RankToggle`; `LanguageToggle.tsx` contains `translate="no"`, `aria-label`, `h-11`, the visible text `"EN"` / `"TH"`, and the labels `"Switch to English"` / `"เปลี่ยนเป็นภาษาไทย"` (marked `// i18n-ignore`); `Settings.tsx` has `FilterChip` options `"ไทย"` and `"English"` calling `setLang`, and no longer contains `"ตอนนี้มีแค่ภาษาไทย"`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/i18n/switch.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Toggle: a button, `h-11 min-w-11 px-2 text-sm font-semibold`, styled like the Header's menu button. It shows the other language, `aria-label` is in the target language, and `onClick={() => setLang(lang === "th" ? "en" : "th")}`.
  - Settings: `Section title={t("ภาษา")}` with a row: title `t("ภาษาที่ใช้แสดง")`, description `t("ชื่อฮีโร่และไอเทมเป็นชื่ออังกฤษในเกมเสมอ ข้อมูลเกมยังเป็นภาษาไทย")`, and two `FilterChip` (`active={lang === …}`, labels in their own language, `// i18n-ignore`).
  - Add English entries for the new keys (`ภาษา` → "Language", `ภาษาที่ใช้แสดง` → "Display language", the description → "Hero and item names always use their in-game English names. Game data is still in Thai.") to the pack the report names.
  - Check the Header at 375px with RankToggle, bell and avatar visible (signed in). If it overflows, render `LanguageToggle` in the MobileDrawer header next to the logo for `< lg`, and in the Header for `lg+`. Write which one you used in the commit message.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit and push** `feat(i18n): TH/EN switch in the header and Settings`

### Task 5: Dates, relative time and role labels

**Files:**
- Modify: every `src/**` file with the literal `"th-TH"` outside admin (`grep -rln '"th-TH"' src | grep -v -e pages/Admin -e features/admin`), `src/lib/timeAgo.ts`, `src/features/heroes/HeroFilters.tsx` (`useFilterLabels`, `RoleFilterRow`)
- Create: `src/i18n/terms.ts`
- Test: `tests/i18n/format.test.ts`

**Interfaces:**
- Consumes: `locale`, `lang`, `translate`, `registerPack`.
- Produces: `src/i18n/terms.ts`: `const ROLE_EN: Record<string, string>` (spec values). `src/lib/timeAgo.ts`: `timeAgo(iso: string, now?: number, lng?: Lang): string` (default `lang`). English: "just now", "1 minute ago" / "{n} minutes ago", "1 hour ago" / "{n} hours ago", "1 day ago" / "{n} days ago", then `toLocaleDateString(<locale for lng>, { day: "numeric", month: "short", year: "numeric" })`.

- [ ] **Step 1: Write failing tests** `tests/i18n/format.test.ts`: `timeAgo` with fixed `now`: th 30 s → `"เมื่อสักครู่"`, th 5 min → `"5 นาทีที่แล้ว"` (unchanged); en (after registering the `shell` pack) 5 min → `"5 minutes ago"`, 1 h → `"1 hour ago"`, 2 days → `"2 days ago"`, 40 days → contains `"2026"` (C.E.). `ROLE_EN.carry === "Carry"`, plus all 6 codes. Source check: no `"th-TH"` literal in in-scope files.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/i18n/format.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Replace each `"th-TH"` with `locale` (relative import in test-imported modules, per Global Constraints). `timeAgo` uses `translate(lng, …)` with English function values in `shell.ts`. `roleLabel(code)` / `RoleFilterRow` labels: `lang === "en" ? ROLE_EN[code] ?? code : <current behaviour>`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit and push** `feat(i18n): locale-aware dates, English relative time and role labels`

### Tasks 6–13: Migrate strings, one area per task

Every migration task follows the same steps, with its own prefixes:

- [ ] **Step 1: Add the task's prefixes to `MIGRATED`** in `tests/i18n/migrated.ts`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/i18n/coverage.test.ts`. Expected: FAIL, listing the area's raw Thai and missing keys.
- [ ] **Step 3: Wrap and translate.** Run `node --experimental-strip-types scripts/i18n-report.ts <prefix>` for each prefix.
  - JSX text → `{t("…")}`. Thai attributes → `attr={t("…")}`. Thai template literals → `t("… {name} …", { name })`.
  - Module-level Thai constants stay, and are wrapped where shown: `t(LABELS[x])`. Thai that is data or AI input not shown to the player gets `// i18n-ignore`.
  - Same Thai with a different meaning → a `ctx` argument.
  - Rich text: split it into pieces, or add a tiny `<T text="… {link} …" link={…} />` in `src/i18n/T.tsx` (no `dangerouslySetInnerHTML`).
  - Elements showing DB game data get `lang="th"`.
  - Then paste English into the packs the report names, per spec §6.5.
- [ ] **Step 4: Run** `npm test`. Expected: PASS (coverage clean for the area, no other test broken; tests asserting Thai output still pass because `th` is passthrough).
- [ ] **Step 5: Commit and push** `feat(i18n): English UI for <area>`

| Task | Area | `MIGRATED` prefixes | Extra |
|---|---|---|---|
| 6 | App frame and shared UI | `src/layouts/`, `src/components/`, `src/hooks/`, `src/lib/`, `src/services/`, `src/pages/Home.tsx`, `src/pages/NotFound.tsx`, `src/features/home/` | Includes `RouteMeta` titles and share-image text (`lib/share-image`). **Test:** `bottomNav labels fit`: the English values of `"หน้าแรก"`, `"สถิติ"`, `"เพิ่มเติม"` are each ≤ 10 chars |
| 7 | Shared features | `src/features/announcements/`, `whatsNew/`, `notifications/`, `auth/`, `pwa/`, `share/`, `community/`, `comments/`, `favorites/`, `balance/`, `maintenance/`, `seasonal/`, `coach/`, `dashboard/`, `settings/` | What's New: the display wraps `t(item.text)`. Every existing release item gets English. Coach: wrap Quick Chat labels **and** prompt text |
| 8 | Heroes, game data, stats | `src/pages/Heroes.tsx`, `HeroDetail.tsx`, `GameData.tsx`, `GameDataDetail.tsx`, `PatchNotes.tsx`, `Stats.tsx`, `src/features/heroes/`, `gameData/`, `stats/`, `proStats/` | `lang="th"` on skill / passive / balance-reason / patch-notes text |
| 9 | Draft Assistant | `src/pages/DraftAssistant.tsx`, `src/features/draft/` | The largest area (35 files). AI-opponent reasons shown to players are UI, so translate them |
| 10 | Tier List | `src/pages/TierList.tsx`, `src/features/tierlist/` | Share PNG labels |
| 11 | Counter, Matchup, Combo, Build | `src/pages/CounterPick.tsx`, `Matchup.tsx`, `Combos.tsx`, `ItemBuild.tsx`, `BuildDetail.tsx`, `BuildEditor.tsx`, `src/features/counter/`, `matchup/`, `combo/`, `build/` | `lang="th"` on counter reasons and matchup tips |
| 12 | Account, community and misc pages | `src/pages/Matches.tsx`, `Profile.tsx`, `PlayerProfile.tsx`, `UserByHandle.tsx`, `Favorites.tsx`, `Login.tsx`, `Register.tsx`, `ForgotPassword.tsx`, `ResetPassword.tsx`, `Notifications.tsx`, `Feed.tsx`, `Learn.tsx`, `GuideDetail.tsx`, `GuideEditor.tsx`, `MyGuides.tsx`, `Contact.tsx`, `DiscordLink.tsx`, `Settings.tsx`, `src/features/matches/`, `profile/` | Supabase Auth error messages the client maps to Thai get English too |
| 13 | Legal | `src/pages/Legal.tsx` | Add, at the top of each legal page in `en` only, "This is a translation. The Thai version is the official one." |

### Task 14: Coach AI answers in the chosen language

**Files:**
- Modify: `src/services/ai.ts:8-10`, `supabase/functions/ai-coach/prompt.ts`, `supabase/functions/ai-coach/index.ts` (`req.json()` at line 201, `SYSTEM` uses at lines 266, 343, 428)
- Test: `tests/coach/prompt.test.ts` (add cases), `tests/coach/langRequest.test.ts`

**Interfaces:**
- Produces (`prompt.ts`): `function coachSystemPrompt(lang: "th" | "en"): string`. `"th"` returns `COACH_SYSTEM_PROMPT` unchanged. `"en"` returns `COACH_SYSTEM_PROMPT + "\n" + COACH_EN_RULE`, where:
  `COACH_EN_RULE = "Language override: the player chose English. Answer entirely in natural, simple English. Keep hero, item, skill, rune, enchantment and spell names exactly as given. Where the rules above fix Thai wording (for example CC types), use the usual English game terms instead (CC, knock-up, stun, slow, push, pull). Context data may be in Thai: translate it as you explain."`
- Client body: `{ prompt, context, action, lang }`, with `lang` from `@/i18n`.

- [ ] **Step 1: Write failing tests.** `prompt.test.ts`: `coachSystemPrompt("th") === COACH_SYSTEM_PROMPT`; `coachSystemPrompt("en")` ends with `COACH_EN_RULE`, and differs from the Thai prompt (so cache keys differ). `langRequest.test.ts` (reads `index.ts` as text): the handler destructures `lang` from `req.json()`, normalises it with `=== "en" ? "en" : "th"`, and calls `coachSystemPrompt(`; the `cacheKey([` array and both model calls use that per-request prompt; the module-level `SYSTEM` constant is gone. `ai.ts` sends `lang`.
- [ ] **Step 2: Run** `node --experimental-strip-types --test tests/coach/prompt.test.ts tests/coach/langRequest.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** per the Interfaces. Leave the existing comment that says `model` from the client is ignored true: read only `prompt`, `context`, `action`, `lang`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit and push** `feat(coach): answer in the player's language (Edge Function deploy held for approval)`. Do **not** deploy `ai-coach`.

### Task 15: Close-out, budgets, docs, version

**Files:**
- Modify: `tests/i18n/migrated.ts` (`["src/"]`), `package.json` and `package-lock.json` (root `version` → `1.4.0`), `src/features/whatsNew/releases.ts` (1.4.0 note first), `CHANGELOG.md` (`## [1.4.0]`), `docs/Design.md` §0 rule 8 and §8, `docs/superpowers/specs/2026-11-29-bilingual-ui-design.md` (status → approved 2026-11-29; record any deviations)

- [ ] **Step 1: Set `MIGRATED = ["src/"]`** and run `node --experimental-strip-types --test tests/i18n/`. Expected: FAIL only on any leftovers. Fix them (wrap, translate, or `i18n-ignore` with a reason).
- [ ] **Step 2: Version and notes.**
  - Bump to 1.4.0.
  - Add the What's New 1.4.0 item (Thai: "เลือกภาษาอังกฤษได้แล้ว กดปุ่ม EN ด้านบน หรือในหน้าตั้งค่า" / English: "RoV LAB now speaks English. Tap EN at the top, or switch in Settings.") and its pack entry.
  - Write the CHANGELOG entry (Added / Changed / Not translated).
  - Rewrite Design.md §8: copy is Thai-first, and every UI string goes through `t()`. Cover the English style, a terms table with an English column, the `ctx` / `i18n-ignore` / `lang="th"` rules, "no `t()` at module scope", and the relative-import rule.
- [ ] **Step 3: Run** `npm run typecheck && npm test && npx vite build`. Expected: all pass.
- [ ] **Step 4: Measure** from `dist/` against a `main` build (`git stash`-free: build `main` in a temp worktree).
  - Thai-mode total JS gzip delta: sum of `gzip -9c dist/assets/*.js | wc -c`, minus the `en/*` pack chunks. It must be ≤ 4096 bytes.
  - Shell pack chunk gzip: ≤ 15360 bytes. If over, add the build-time key hashing allowed by spec §6.2 and re-measure.
  - Record both numbers in the CHANGELOG and the spec.
- [ ] **Step 5: Manual pass** (Vercel Preview of `1.4.0` or `npx vite preview`).
  - In English, open every public page at 375 / 768 / 1024 px. Check for no overflow and no Thai UI text left (game data and user content excepted).
  - In Thai, check Home's Network tab shows no `en/` chunk.
  - Googlebot user-agent with `localStorage["rovlab:settings:lang"]="en"` → Thai.
  - Storage blocked (private window) → TH/EN still switches.
  - Write the results in the report.
- [ ] **Step 6: Commit and push** `chore(release): 1.4.0 bilingual UI`. Then ask the owner before opening the PR. Remind them that `ai-coach` still needs an approved deploy.
