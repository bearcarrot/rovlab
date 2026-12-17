# Changelog

All notable changes to RoV LAB are documented here.

## [1.8.0] - 2026-12-17

### Added
- **Find Your Friend:** ค้นหาผู้เล่นจากแรงก์ เลน สไตล์และช่วงเวลาที่เล่น รองรับการปัดหรือปุ่ม Like/Pass และจับคู่เมื่อกด Like ให้กันทั้งสองฝ่าย
- แสดงรายชื่อ Match พร้อมชื่อในเกมและช่องทางติดต่อที่เจ้าของโปรไฟล์เพิ่มไว้ หลังจาก Match ที่ยัง active เท่านั้น
- เพิ่มการยกเลิก Match, บล็อก และรายงานผู้เล่น พร้อมหน้าจัดการรายงานสำหรับ Admin

### Changed
- โปรไฟล์สาธารณะไม่ส่งชื่อในเกมหรือช่องทางติดต่อผ่าน RPC อีกต่อไป ช่องทางเหล่านี้เข้าถึงได้ผ่าน Match ที่ยัง active เท่านั้น

### Security / Database
- เพิ่ม Preferences, Swipes, Matches, Blocks และ Reports โดยเปิด RLS และไม่ให้ Client อ่าน/เขียนตารางโดยตรง
- ใช้ RPC ตรวจสอบตัวตนและสิทธิ์ฝั่งฐานข้อมูล; การยกเลิก Match หรือบล็อกจะปิดการเข้าถึงข้อมูลติดต่อทันที
- จำกัดการเลือกผู้เล่นเริ่มต้น 120 ครั้ง/วัน และรายงาน 5 ครั้ง/วัน; ไม่มี Chat, Realtime, GPS หรือระบบ Presence

## [1.7.2] - 2026-12-12

### Fixed
- แก้การแสดง `\\n` / `\\r\\n` ที่หลุดมาเป็นตัวอักษรในข้อความ Coach AI ให้ขึ้นบรรทัดใหม่ตามปกติ ทั้งข้อความผู้ใช้และคำตอบ AI

## [1.7.1] - 2026-12-12

### Fixed
- ปรับภาพ PNG ของ Macro Planner ให้แสดงฮีโร่ เส้นทาง หมุด Eye และ Zone ให้ตรงกับหน้าเว็บ
- เตรียมภาพแชร์ล่วงหน้าเพื่อให้แชร์หรือดาวน์โหลดได้ในครั้งเดียว พร้อมใช้ Toast กลางของแอปแทนข้อความแจ้งว่ารูปพร้อมแล้ว

## [1.7.0] - 2026-12-12

### Added
- Draft Assistant นำ Favorites มาเป็นคะแนนความถนัดเพิ่มเติมแบบมีเพดาน โดยไม่เปลี่ยน WR / PR / BR หรือคะแนน Meta เดิม
- แยกตัวเลือก First Pick ออกจากแผง Ban ทั้งในโหมดแรงค์และโหมดแข่งขัน
- แสดงโหมดแก้ไขเมื่อ Draft ครบแล้ว ให้เปลี่ยนฮีโร่ในช่องเดิมได้โดยไม่ติดลำดับ Turn
- Coach AI แสดงโควต้าคงเหลือและเวลารีเซ็ตจากผล RPC ที่หักโควต้าอยู่แล้ว ไม่เพิ่ม query สำหรับอ่านยอด
- วิเคราะห์เกมแสดงจำนวนรูปที่เลือกได้และโควต้าส่วนตัวคงเหลือ พร้อมเวลารีเซ็ต
- Admin / Super Admin ใช้โควต้าส่วนตัวของ Coach AI และ Game Analysis ได้ไม่จำกัด; โควต้ารวมของ OCR/Gemini ยังคงทำงานเพื่อควบคุมต้นทุน

### Changed
- Game Analysis ปฏิเสธการเลือกรูปเกิน 3 รูปด้วยข้อความ “เลือกได้ครั้งละไม่เกิน 3 รูป”
- Combo Editor ตรวจสอบการจัดเลนแบบจับคู่จริง รองรับฮีโร่ Flex และแจ้งเตือนเมื่อไม่มีการจัดเลนที่ไม่ซ้ำกันได้

### Security / Database
- เพิ่ม DB guard สำหรับ Combo เพื่อป้องกันชุดฮีโร่ที่ไม่สามารถแบ่งเลนไม่ซ้ำกันได้ ทั้งการสร้างและการแก้ไข โดยใช้ข้อมูล `heroes.lanes` ที่มีอยู่
- ปรับ `consume_ai_quota` ให้คืนจำนวนคงเหลือจากการหักโควต้าใน RPC เดียว และคงสิทธิ์ Admin bypass ไว้
- ปรับ `consume_ocr_quota` ให้ Admin bypass เฉพาะโควต้าส่วนตัว โดยยังคง global request cap เดิม

## [1.6.0] - 2026-12-08

### Added
- **Macro Planner (#536):** วางแผน Macro บนแผนที่ด้วยการวางและลากฮีโร่แยกทีมฟ้า/ทีมแดง วาดเส้นทาง ปักหมุดและกำหนดโซน แบ่งแผนเป็น Step เล่นภาพจำลอง และบันทึกในเครื่องผ่าน IndexedDB
- นำเข้า/ส่งออก Scenario เป็น JSON และแชร์หรือดาวน์โหลดภาพ PNG ของแต่ละ Step

### Changed
- ปรับ Topbar Rank selector ให้กรอบโฟกัสค้างเฉพาะการใช้งานด้วยคีย์บอร์ด (#537)
- ปรับข้อความยืนยันการคัดลอกชื่อผู้ใช้ให้ชัดเจนขึ้น (#538)

### Fixed
- กรองวิดีโอ Mod Skill ออกจาก Hero Detail โดยไม่ตัดวิดีโอประเภทอื่น (#539)
- เพิ่มทางลัดไปหน้าโปรไฟล์และช่องทางติดต่อในรายละเอียดผู้ใช้ฝั่ง Admin (#540)
- แสดงชื่อผู้สร้างในรายการ Community Combo ฝั่ง Admin (#541)

### Admin / rollout
- เพิ่มการรองรับการส่ง Push Alert จากหน้า Admin (#542); ต้องใช้ migration และ deploy Edge Function ก่อนเปิดใช้งานจริง

## [Unreleased]

### Added
- Web Push (`docs/MOBILE_APP_PLAN.md` phase 3, `docs/WEB_PUSH.md`): a member can get a phone or desktop notification when someone replies to or mentions them in a comment. Admins can push a live announcement (Admin → ประกาศ → ส่งแจ้งเตือน, once per announcement, at most 3 per 24 h). Settings → การแจ้งเตือน turns this device on or off and picks replies / announcements (saved on the account). iPhone/iPad need the site on the Home Screen (iOS 16.4+), and the row says so; LINE and Facebook in-app browsers are told to open Safari or Chrome.
  - Database (`20261202130000_web_push.sql`): subscriptions, preferences and a job queue (unique per notification or announcement, so a retry never sends twice). A reply/mention trigger queues a job only when the member has a device and replies on, so members without push cost nothing. `pg_net` calls the new `push` Edge Function with a shared secret from Vault. The tables have no client access; members use four RPCs on their own rows only.
  - `supabase/functions/push`: RFC 8291 encryption and RFC 8292 VAPID with WebCrypto, no libraries (`tests/push/webpush.test.ts` decrypts with `node:crypto` and matches the RFC 8291 test vector). VAPID keys are generated once and kept in Vault, so there are no secrets to set by hand. Endpoints must be on the push-service allowlist (FCM, Mozilla, Apple, WNS), checked both in SQL and in the function, and redirects are not followed. Expired devices (404/410) are removed.
  - `public/sw.js` (`VERSION` v4): shows the notification, opens only same-origin paths, and tells open tabs to re-count the bell. Signing out removes this browser's subscription, so a shared device stops showing the previous member's replies. The push module loads only on Settings, at sign-in when push is on, and at sign-out.

### Security
- Workers Cache poisoning on `/sb-rest`: a guest read sent with `Accept: text/csv`, `Range`, `Prefer: count=exact` or the single-object media type could be stored under the plain JSON cache key and served to every visitor (an empty or one-row hero list, CSV instead of JSON). Only plain-JSON anon reads are cached now, and the cache is filled with fixed headers (`isPlainAnonVariant`, `tests/cloudflare/workersCache.test.ts`).
- `/api/sb` (Worker and Vercel) accepts only PostgREST read syntax (`isPostgrestReadQuery`: one `select`, known filter operators, numeric `limit`/`offset`, at most 24 parameters). Cache-busters such as `&x=1` or `&_=<time>` get 400 instead of a guaranteed cache miss on Supabase. Every query the site and the `index.html` prefetch build still passes (`tests/cloudflare/queryShape.test.ts`, `tests/build/earlyPrefetch.test.ts`).
- Guide cover uploads (`/api/guide-upload` → R2) have a daily quota: 10 per member and 200 site-wide per Bangkok day. Suspended accounts cannot upload. The quota is checked with the member's own token after the image is validated, so a rejected file costs nothing (`20261202120000_guide_upload_quota.sql`; logic in `api/_upload/guide.ts`, `tests/uploads/guide.test.ts`). Before this, one account could fill the R2 Free tier.
- Contact form: guests share 100 messages per 24 h and members 200, counted separately, so a guest flood with rotating e-mail addresses can no longer block members (`20261202120500_contact_member_cap.sql`).

### Changed
- Smaller first load: the app builds its Supabase client from `@supabase/auth-js`, `postgrest-js` and `functions-js` (`src/lib/supabaseClient.ts`) without Realtime and Storage, which it never used. Main chunk: 249.6 → 222.6 kB gzip (−27 kB). The auth storage key is the same, so members stay signed in. `tests/lib/supabaseClient.test.ts` checks that every call shape sends the same requests as `createClient()`, for both key formats, as a guest and signed in.
- Data retention runs daily with Supabase Cron (`20261202150000_scheduled_retention.sql`, 03:17 Bangkok). It removes activity events older than 90 days, notifications read and older than 90 days (unread: 180 days), upload counters older than 14 days, push jobs older than 30 days, and cron's own log older than 7 days. `purge_old_user_activity()` existed but was never scheduled.
- Hero videos: the YouTube cache lasts 48 h by default, minimum 36 h (`YOUTUBE_CACHE_TTL_HOURS`). The old 24 h default refreshed all ~130 heroes at 100 units each, about 13,000 units a day against a 10,000-unit quota. The quota math in `docs/HERO_VIDEOS.md` is corrected.
- Public `/api/sb` reads (hero data, stats, official tier lists, announcements, skill-tag colors) move from the Worker's per-data-center `caches.default` to Cloudflare Workers Cache (`[cache] enabled` + `WORKERS_CACHE = "on"` in `cloudflare/request-proxy/wrangler.toml`): tiered, 7-day edge TTL (announcements 1 day, still cut at the next scheduled start/end), browsers `max-age=0`, `Cache-Tag` per table including embedded tables. Goal: fewer Supabase API Gateway log lines (2026-12-01, 10:46–10:56 BKK: 297 of 376 Supabase log lines were edge logs, ~75 of them per-hero cache misses across 3–4 data centers, 26 the announcement snapshot at a 60 s TTL, 22 official tier lists at 5 min). `WORKERS_CACHE` off keeps the previous behavior exactly. Deploy checklist in `cloudflare/request-proxy/README.md`.
- Admin saves purge the affected tags right away: `POST /api/sb { purge }` with the admin's token (Worker checks `rpc/is_admin`), batched 4 s because Workers Cache purges are limited to 5 per minute. Covers announcements, generic admin table edits and the rank / pro / balance / skill imports. Admin → ตั้งค่า → บำรุงรักษา has a manual "ล้าง cache ทั้งหมด" button; a failed automatic purge shows a toast.
- `effect_tag_styles` (public read) goes through `/api/sb` like the other public game tables.
- Maintenance mode is back on every page. `MaintenanceGate` was taken out in #437 because every visit called `rpc/get_maintenance` straight on Supabase (~227k calls, 25 Sep–11 Nov). Visitors now read `/api/sb?t=maintenance_snapshot` from Workers Cache: 1 h edge TTL, cut at the next start/end, tag `sb-maintenance`, purged after every admin save/disable. Supabase sees about one call an hour; each check is one Worker request. Admins, the admin tab and dev still read the RPC directly, and a failed edge read falls back to it. The maintenance page has English in the shell pack.
- `rank_assets`, `matchups`, `pro_sources` and `guide_categories` (RLS public read, admin-edited) go through `/api/sb`. Rank edits purge `rank_assets`; matchups and guide categories purge through the generic admin editor; pro imports purge `pro_sources` too.
- All seven Cloudflare Worker routes are now **fail open** (were fail closed): past the Workers Free daily request limit, requests fall back to the Vercel handlers instead of Cloudflare error 1027. The deploy workflow warns about a fail-closed route and re-adds a dropped route as fail open. See `cloudflare/request-proxy/README.md`.
- Fewer Worker requests per visit (Workers Free plan: 100k/day per account; 29 Nov–2 Dec used 62k–79k a day, cache hits included):
  - The announcement snapshot also carries the maintenance row, so the maintenance gate and the announcement bar share one request (edge TTL 1 h, cut at either schedule's next start/end, tags `sb-announcements` + `sb-maintenance`). A finished snapshot is reused for 15 s with its clocks moved forward. `t=maintenance_snapshot` stays as the fallback.
  - Hero Detail takes the hero's stat and curated tier from the hero list the pager loads anyway, instead of a second per-hero `hero_stats` query. A hero without stats in the list still gets the strict per-hero query.
  - Role/lane chip icons and labels and skill-tag colours are kept 6 h in localStorage (ttlCache `meta:` keys) instead of once per tab; admins bypass, admin edits still clear them.
- Fewer per-visit reads for signed-in players: `is_admin` is shared for 30 min per user (was 30 s), the announcement-dismissal reconciliation is skipped when this device reconciled the same account in the last 12 h with nothing new, and returning to the tab re-counts notifications after 5 min (was 30 s).
- The offline page (`public/offline.html`) follows the app theme: the saved System / Dark / Light choice, else the device. It runs the same theme script as `index.html`, copied byte for byte, so the existing CSP hash covers it and `vercel.json` is unchanged. Its colors are the app tokens for both themes (`tests/pwa/offlineTheme.test.ts`); the dark page is pixel-identical to before. Service worker cache `rovlab-offline-v2` → `v3` so installed copies pick up the new page.
- The offline page is in Thai or English by the app's rules (`?lang=`, the saved choice, a Thai browser or Asia/Bangkok, else English; `tests/pwa/offlineLang.test.ts` runs it against `resolveLang`). Both texts are in the page and CSS shows one by `<html lang>`; the checklist is named by its visible heading. The language script's hash is added to the CSP `script-src` in `vercel.json`.
- The language switch is removed from the header (the owner found the top bar crowded); the language is changed only in Settings → ภาษาที่ใช้แสดง. `LanguageToggle.tsx` is deleted. The 1.4.0 What's New note now points to Settings instead of the old EN button.

### Fixed
- The Home page prefetch in `index.html` never matched: its `select` lists had spaces, and supabase-js removes whitespace before building the URL, so every logged-out Home landing without a fresh cache fetched heroes, balance changes, the latest patch, hero stats and both tier-list tables twice (up to 6 extra Worker requests, under two different edge cache keys). The selects carry no spaces now; `tests/build/earlyPrefetch.test.ts` runs the real inline script and compares its URLs with the ones supabase-js builds from the services' column strings. CSP hash for that script updated in `vercel.json`.
- Scheduled announcements in a tab opened from an edge copy start/end on time: the snapshot's `serverNow` is moved forward by the response's `Age` header (`src/lib/cacheAge.ts`). Before, the client clock offset was off by the copy's age, up to a day, so timers in that tab ran late by as much. A fresh page load was not affected (the edge copy expires at each start/end).
- Renaming a pro tournament's URL or deleting it purges cached `hero_stats` too (the RPC moves or deletes that tournament's stat rows).
- Typing in the username (@handle) field no longer zooms the page on iPhone: the field is 16px on phones (14px from `sm`), like the shared `Input` (`tests/community/handleInputZoom.test.ts`).
- Same fix for the other fields that were 14px on phones: every Game Analysis review field (result, score, game time, match date, K/D/A/Gold/rating, hero name), the item search box in the item picker, and the time box in the date-time picker (`tests/matches/reviewInputZoom.test.ts`). A site-wide check found no other text field under 16px on phones; the shared `Select` is a Radix button, so it never triggered the zoom.
- Game Analysis review: no more empty strip on the right of the page on phones after uploading a screenshot. The K/D/A/Gold/rating header icons in the 720px review table carry `sr-only` labels (`position: absolute`); with no positioned ancestor they escaped the table's scroll box and the page's overflow clipping and stretched the page to the table's width. The scroll box is now `relative` (`tests/matches/reviewTableOverflow.test.ts`).

## [1.5.0] - 2026-11-30

Light theme and a theme switch (spec: `docs/superpowers/specs/2026-11-30-light-theme-design.md`, plan: `docs/superpowers/plans/2026-11-30-light-theme.md`).

### Added
- Light theme (palette B, cool gray): light gray page, white cards, darker gold. Every light text color reaches at least 4.6:1 on the page, card and raised backgrounds (`tests/ui/lightTheme.test.ts` computes it).
- Settings → ธีม: ตามระบบ / มืด / สว่าง (System / Dark / Light), default System. Switching applies at once; System follows the device while the page is open; Reset returns to System. Saved in `rovlab:settings:theme-mode`.
- `index.html` sets the theme before first paint with the same rules as the app (tested in `node:vm`), so there is no flash of the wrong theme. The CSP hash for that script is updated in `vercel.json`.
- White Role / Lane icons are inverted in the light theme (`FilterIcon`, class `icon-mono`). Hero and item images are not. On a gold fill (selected chip, profile lane badge) the icon takes the fill's text color instead (class `icon-on-accent`): white on light, dark ink on dark. On dark this replaces the old white icon on gold.

### Changed
- **Everyone starts on System**, including returning players: the old `rovlab:settings:theme` key held `dark` for every visitor because the V1.1.2 dark lock wrote it, so it is no longer read.
- New tokens: `--shadow-card` (card shadow; dark value unchanged) and `--sheen` (white on dark, ink on light) for faint highlights and hairlines.
- Light-only versions for colors that assumed a dark page: Home gold text, gold buttons and glow tiles; effect tags; tier orange / blue text; Christmas snow, Halloween webs and a night scrim for the New Year show. Donation logo filters now apply in the dark theme only.
- `tests/ui/designSystem.test.ts`: colors outside the tokens are allowed only in reviewed files, each with its reason.
- Team damage bar (Draft Assistant, the Home preview, the community Draft spotlight and the Draft share image): physical damage is red and magic damage is blue, the same as the skill tags, with a color dot by each label. Before, physical was blue and magic gold.
- Settings theme and language choices, and the Draft mode switch, are one joined segmented control (`SegmentedControl`, `src/components/ui/segmented-control.tsx`) instead of separate chips. The white Google sign-in button gets the input border and a soft shadow in the light theme.
- English: the shell pack (loaded before the first render) now holds only strings the first render can show. Strings shared by several lazy routes moved to a new `common` pack that loads with every route pack, in parallel with the page chunk. Shell pack 17.41 → 13.12 kB gzip on the Vercel build of 0319e53 (the 15 KB budget is met); common ~5.1 kB (estimated). Thai users still load no pack.

### Not changed
- The dark theme looks the same. Share images, the PWA manifest colors and the Android splash stay dark.

## [1.4.0] - 2026-11-29

RoV LAB in Thai and English (spec: `docs/superpowers/specs/2026-11-29-bilingual-ui-design.md`, plan: `docs/superpowers/plans/2026-11-29-bilingual-ui.md`).

### Added
- English interface. A TH/EN switch sits in the header next to the rank switch, and Settings has a "ภาษา" section with ไทย / English. The choice is saved in `localStorage` (`rovlab:settings:lang`) and the page reloads in the new language; when storage is blocked it reloads with `?lang=` instead, which is then removed from the address bar.
- First visit: Thai when the browser language is Thai or the time zone is Asia/Bangkok, otherwise English. Search and link-preview bots always get Thai (a saved choice or `?lang=` can't change that), so URLs, SEO and share previews stay Thai. LINE's in-app browser counts as a person, not a bot.
- `t("ไทย")` (`src/i18n/`): the Thai text is the key. Thai mode returns it as is; English mode looks it up in `src/i18n/en/<pack>.ts` (17 packs: shell plus one per route group) and falls back to the Thai for anything missing. English users load the shell pack before the first render and each route's pack in parallel with its page chunk; Thai users never request a pack.
- Every UI string in `src/` (admin pages excluded) goes through `t()`, about 2,400 strings: navigation, breadcrumbs, page titles and descriptions, toasts, empty and error states, Draft Assistant, Tier List, Counter Pick, Matchup, Combo, Item Build, Game Analysis, profiles, guides, notifications, the feed, account pages, Settings, What's New (every release note) and the legal pages. Dates and relative times follow the language (`en-GB` in English); role names come from `ROLE_EN`.
- Legal pages in English start with "This is a translation. The Thai version is the official one."
- Coach AI answers in English for English users: the client sends `lang`, and `ai-coach` adds an English override to the unchanged Thai system prompt (separate cache entries per language). **Needs an approved `ai-coach` deploy**; until then Coach AI keeps answering in Thai.
- Guard tests (`tests/i18n/`): every Thai string in `src/` has English in the right pack, no stale or duplicate entries, no `t()` at module scope, language resolution, `t()` behaviour, packs load in parallel with routes, legal notice, key hashing. `scripts/i18n-report.ts` lists what is missing for a path.

### Changed
- The Settings "ภาษา · Language" note from 1.3.0 (Thai-only site, browser translation steps) is replaced by the real switch.
- Production builds ship pack keys as short hashes of the Thai text (`hashKey`, FNV-1a), so English packs don't carry the Thai twice (shell pack 27.84 → 17.41 kB gzip). Dev and the tests keep readable keys.
- `docs/Design.md` rule 8 and §8: Thai-first copy through `t()`, the pack / `ctx` / `// i18n-ignore` / `lang="th"` / module-scope / relative-import rules, and an English column in the terms table.

### Not translated
- Game data from the database (skills, items, counter reasons, matchup tips, balance notes, Patch Notes text) stays Thai and is marked `lang="th"`. Hero and item names were already English.
- User content (comments, guides, build and combo notes, Tier List names) is shown as written.
- Admin pages, and the text of error messages that come from Edge Functions.

### Measured (Vercel builds of `main` 250952c and `1.4.0` 892491b, Vite gzip sizes)
- Thai mode: the entry chunk (Home's first load) grows by 1.51 kB gzip (242.73 → 244.24 kB) and Home makes no extra request. Across all 123 JS chunks Thai-mode JS grows by 5.38 kB gzip, mostly the `t()` wrappers spread over the route chunks (0–0.5 kB each). The plan had estimated at most 4 KB in total.
- English mode: the shell pack is 17.41 kB gzip, over the 15 KB budget in the spec. All 17 packs together are 52.88 kB gzip.

## [1.3.0] - 2026-11-28

Supporter badge for donors and a non-commercial Home while the site runs on Vercel Hobby
(spec: `docs/superpowers/specs/2026-11-28-supporter-badge-design.md`).

### Added
- "ผู้สนับสนุน" badge (`SupporterBadge`) for people who donate any amount: permanent, no perks. Shown next to the creator name in comments, Community Drafts / Tier Lists, the draft spotlight, Combo, Build, guides, profiles, the following feed and notifications. Tapping it shows the artwork and the word ผู้สนับสนุน; in rows that are links it is a static image. The small image is inlined (no extra request).
- Admin user detail: grant / revoke the badge with a note (stored in the admin audit log).
- Admin Users page: a "ผู้สนับสนุน" card in the stats strip and a "ผู้สนับสนุน" filter chip (`admin_user_stats` gains a `supporters` count, `admin_list_users` a `supporter` filter; same signatures and grants, in `20261128130000_supporter_badge.sql`, rollback snapshot extended).
- "มีอะไรใหม่" popup: Thai release notes shown once per version after the announcement popup closes (never stacked), and from a "มีอะไรใหม่" menu entry right after "ตั้งค่า" in the sidebar and drawer. No network requests: notes live in `src/features/whatsNew/releases.ts`, the last seen version in `localStorage`. First-time visitors don't get it; people who used the site before see the current release. Donation notes are hidden in the Google Play app. A test keeps the newest note equal to the `package.json` version.
- Easy Donate button next to Ko-fi on Home, and a hint to put the RoV LAB username in the donation message. Both stay hidden in the Google Play app. The two buttons show the providers' own logos (hotlinked, lazy, no referrer, provider name as fallback) straight on the gold theme buttons (CSS filters lighten their dark parts: Ko-fi's outline flips to light, Easy Donate goes white), in two equal columns, so they no longer wrap into uneven rows on phones.
- Settings: a "ภาษา · Language" section saying the site is Thai-only, with short English steps for translating the page in Chrome (Android / computer) and Safari (iPhone / iPad). Answers player requests for an English setting without building a second language.
- Hero, item, enchantment, rune and summoner spell names shown on their own (hero cards, pick grids, tier boards, stat rows, hero detail title and pager, Counter Pick, Matchup, build view) and the RoV LAB logo + name (sidebar, drawer, footer, install button, maintenance page) are marked `translate="no"`, so browser translation leaves the in-game English names alone. Rule added to `docs/Design.md` §8.
- `scripts/db-replica/`: throwaway local PostgreSQL replica that diffs every author RPC (rows and grants) before and after a migration. `supabase/rollback/20261128_author_rpcs_before.sql`: byte-identical snapshot of the live author RPCs.

### Changed
- The red number on the แอดมิน menu item (Sidebar and drawer) now counts every admin queue: new contact messages, pending Verified Rank requests, Coach AI dislikes to review and new Community reports (it used to count contact messages only). The รายงาน Community tab gets its own badge too. All counts come from one request (`admin_menu_counts`) shared by the sidebar, drawer and admin tabs, which replaces the two to three separate count requests from before; admins only, refreshed on page load, tab return and after an admin handles an item, no polling. Until the migration is applied the badges fall back to the old requests (without the Community count).
- Notification unread count re-polls every 15 minutes while the tab is visible (was 5); coming back to the tab still re-counts if the last count is older than 30 seconds. Fewer Supabase API requests from tabs left open.
- Offline page redesigned to match `docs/Design.md`: WiFi-off icon, a short checklist (Wi-Fi / mobile data, airplane mode, signal) and a full-width "ลองอีกครั้ง" button that reopens the page the person was trying to open. Still a single static file with no script or external files. The service worker cache moves to `rovlab-offline-v2` so installed copies pick up the new page, and a test now fails if `offline.html` changes without a `VERSION` bump.
- Sponsor logos, the "สนใจลงโฆษณา" block and the advertising contact topic are hidden behind `SPONSORS_ENABLED = false` (Vercel Hobby allows non-commercial use only). Sponsor data and the admin page are kept.
- After the prerequisite migration, Combo cards receive the author id, avatar and Verified badge, and guide / moderation lists receive authors who have no public build.

### Database (written, not applied — each needs approval)
- `20261128120000_community_creator_identity_apply.sql`: re-issue of `20261109_community_creator_identity.sql`, which was never applied in production (now marked superseded).
- `20261128130000_supporter_badge.sql`: private `supporters` table, `admin_set_supporter`, `get_my_supporter_status`, two new audit actions, and an appended supporter flag on 8 author RPCs (same names, arguments and grants).
- `20261129100000_admin_menu_counts.sql`: new read-only, admin-only `admin_menu_counts()` returning the four badge counts in one call (each mirrors the count its admin page already uses). Additive; rollback is `drop function public.admin_menu_counts();`.

### Fixed
- The Coach AI button no longer disappears after the screen size changes. It remembers where it was dragged in pixels, and a spot saved on a wider screen (iPad at 50% page zoom, rotating to portrait, a narrower window) left it off-screen. The position is now clamped to the current screen on load, while dragging and on every resize.
- The Ko-fi / Easy Donate pair is centred under the donation text instead of sitting at the left on wide screens.
- The "มีอะไรใหม่" menu text no longer shrinks when a modal or Coach AI opens. The Sidebar and drawer now switch text autosizing off for every item inside them, so future menu items are covered too (the same bug hit the group labels and install button in 1.1.3).

## [1.2.0] - 2026-11-27

Mobile app groundwork (phases 0–2 of `docs/MOBILE_APP_PLAN.md`): a complete installable PWA with an offline page, and everything needed to build the Google Play (TWA) app from GitHub Actions.

### Added
- Minimal service worker (`public/sw.js`): when a page can't be opened because the device is offline, the app shows a Thai offline page (`public/offline.html`) instead of the browser's error screen. It only handles page navigations, always goes to the network first (with navigation preload), and caches nothing else, so JS, images, `/api/*`, Supabase and R2 requests and their costs are unchanged and no old files linger after a deploy.
- Registered only in production over https after the page has loaded (`src/features/pwa/registerServiceWorker.ts`); setting `VITE_DISABLE_SW=1` and redeploying unregisters it on every device.
- Web app manifest: `id`, `categories`, `launch_handler` and home-screen shortcuts for Tier List, Draft Assistant, Counter Pick and all heroes.
- Tests for the service worker, offline page, cache headers and manifest (`tests/pwa/serviceWorker.test.ts`).
- Google Play (Trusted Web Activity) groundwork: `android/twa-manifest.json` (package `app.rovlab`), a manual GitHub Actions workflow (`.github/workflows/android.yml`) that creates the upload key once and builds the signed `.aab`/`.apk` with a pinned Bubblewrap (pull requests touching `android/` get a test build with a throwaway key), and a step-by-step guide in `android/README.md`.
- `isAndroidApp()` (`src/features/pwa/androidApp.ts`): recognizes the Play app from its `?source=twa` launch URL or `android-app://app.rovlab` referrer, remembers it for the tab in `sessionStorage` and removes the marker from the address bar.

### Changed
- In the Google Play app, the Ko-fi donation card on Home and the "ติดตั้ง RoV LAB" button are hidden (Play payments policy / already installed). Sponsors and the advertising contact stay. The website and the installed PWA are unchanged.
- Vercel skips web builds for commits that only touch `android/`.
- `docs/Design.md`: service worker rules; the stack list no longer mentions Vercel Analytics / Speed Insights (not used).
- `docs/MOBILE_APP_PLAN.md`: phase 0–2 status, decisions (personal Play account, GitHub Actions builds, Ko-fi hidden in the app, first notifications: admin announcements and comment replies) and the narrower service-worker design.
- Draft Assistant: "ตั้งค่าการแนะนำ" (tier source, Counter/Combo data source) is collapsed by default and its summary line shows the current choices; repeated captions were removed and the helper texts, recommendation notes, warnings, login dialog and onboarding tour were shortened. Heuristic labels on the win-probability bar, team meters, AI opponent and share image stay visible.
- Game Analysis upload and review: shorter instructions and field hints. The privacy notes (Gemini, nothing stored, anonymous item sharing) are kept.
- Tier List, Item Build (rune board, item usage, build note), Matchup, Hero Detail (videos, outdated-patch notice), Counter Pick and Combo: shorter subtitles and helper lines; the Tier List tour was tightened.
- `docs/Design.md`: new §8.1 rules for copy length (one-sentence subtitles, no captions that repeat the heading, one closed box for long caveats, collapsed rarely-changed settings).

### Fixed
- Saving the profile (display name, bio, game name, contact links, favorite heroes, lanes) failed for everyone with "permission denied for table profiles" since v1.1.0: the client sends `preferred_lanes`, but `authenticated` never had a column UPDATE grant on it, and PostgreSQL rejects the whole update. New migration `20261128000557_profile_preferred_lanes_update_grant.sql` grants it (and records the `handle` grant production already has). `tests/security/profileGrants.test.ts` replays every migration's profile grants and fails if the client updates a column that isn't granted.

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
