# RoV LAB — Design.md

> **ใช้ไฟล์นี้ (`docs/Design.md`) เป็นแหล่งอ้างอิงหลักทุกครั้งที่สร้างหน้าใหม่หรือแก้หน้าเดิม** (ทั้งคนและ AI agent)
> ตรวจทานกับ `main` ณ 2026-12-20 (RoV LAB 1.8.0) โดยอ้างอิงโค้ดจริงเป็นหลัก; ประเด็นที่ยังไม่ได้ตรวจครบระบุไว้ใน `docs/repo-audit-2026-12-20.md`
> ถ้าเอกสารนี้ขัดกับโค้ด **ให้เชื่อโค้ด** แล้วอัปเดตไฟล์นี้ใน PR เดียวกัน

---

## 0. กฎ 12 ข้อที่ต้องจำ

1. **ธีมมืดและสว่างใช้ token ชุดเดียวกัน** (`bg-bg-surface`, `text-text-muted`, `text-accent`, `text-warn` …) ห้ามใส่ hex, สี Tailwind ดิบ (`red-400`, `amber-400`), หรือ `text-white` / `bg-white/5` บนพื้นของแอป และห้ามใช้คลาส `dark:` / `light:` ในคอมโพเนนต์ (หัวข้อ 3.2, มีเทสต์ `tests/ui/designSystem.test.ts`)
2. **Mobile-first** ทุกอย่างต้องใช้ได้บนมือถือก่อน ปุ่มหรือช่องที่กดได้สูงอย่างน้อย 44px (`min-h-11` / `h-11`)
3. หน้าใหม่ใช้ **Page template** ในหัวข้อ 6.1: ครอบด้วย `mx-auto w-full max-w-5xl space-y-5 pb-4` แล้วตามด้วย header (h1 + คำอธิบาย)
4. ใช้ primitive ใน `src/components/ui/*` ก่อนเขียน markup เอง: `Button`, `Input`, `Textarea`, `Select`, `SearchField`, `FilterChip`, `Badge`, `Card`, `ConfirmDialog`, `useToast`
5. ไอคอนฮีโร่ **ต้อง** ใช้ `<HeroIcon>` และลิงก์ไป `/heroes/:slug` ห้ามเขียน `<img>` เอง
6. ข้อมูลทุกก้อนมี 4 สถานะ: `loading` → `Skeleton`, `error` → `ErrorState` (+ retry), `empty` → `EmptyState`, `success` ห้ามแสดง error เป็น “ไม่มีข้อมูล”
7. ดึงข้อมูลผ่าน `src/services/*` ห่อด้วย `cached()` และ select เฉพาะคอลัมน์ที่ใช้ ห้ามเรียก `supabase.from()` ใน component
8. ข้อความ UI เขียน **ภาษาไทยก่อน** และ **ทุกข้อความผ่าน `t()`** พร้อมคำแปลอังกฤษใน `src/i18n/en/<pack>.ts` (ไม่มีคำแปล = เทสต์ไม่ผ่าน) **ชื่อฮีโร่และไอเทมใช้ชื่ออังกฤษในเกม** ข้อมูลเกมจาก DB ไม่แปล คำเฉพาะใช้ตามหัวข้อ 8
9. ข้อมูลประเมิน / heuristic / AI / community ห้ามทำให้ดูเหมือนข้อมูลทางการ ระบุแหล่ง แพตช์ และแรงก์ทุกครั้งที่แสดงสถิติ
10. สลับแรงก์ (`all` / `high` / `pro`) แล้ว **หน้าถูก remount** state ที่ต้องอยู่รอดต้องใช้ `usePersistedState`
11. เพิ่ม route ใหม่ต้องทำครบ checklist ในหัวข้อ 10 (App.tsx, RouteMeta, sitemap/robots, เมนู 2 ที่)
12. ก่อนส่งงานรัน `npm run typecheck`, `npm test`, `npx vite build` ให้ผ่าน ห้ามบอกว่าผ่านถ้ายังไม่ได้รัน

---

## 1. ภาพรวมโปรเจกต์

**RoV LAB — เครื่องมือวิเคราะห์และช่วยตัดสินใจสำหรับผู้เล่น RoV**
แพลตฟอร์มวิเคราะห์และเครื่องมือสำหรับผู้เล่น RoV (Arena of Valor) ชาวไทย เป็นโปรเจกต์ชุมชนอิสระ ไม่ใช่ผลิตภัณฑ์ทางการของ Garena/Tencent

- Production: `https://rovlab.app` (โดเมน `*.vercel.app` redirect มาที่นี่) · รูปและ asset: `https://assets.rovlab.app` (Cloudflare R2)
- ผู้ใช้: ผู้เล่นไทยทุกระดับ ใช้มือถือเป็นหลัก (iPhone Safari / Android Chrome / PWA)
- หน้าสาธารณะเปิดได้โดยไม่ต้องล็อกอิน ล็อกอินเฉพาะข้อมูลส่วนตัว (Matches, Favorites, Profile, editor)

### กลุ่มฟีเจอร์ (ตรงกับเมนู Sidebar)

| กลุ่ม | หน้า (route) |
|---|---|
| หน้าหลัก | หน้าแรก `/` |
| เครื่องมือการแข่งขัน | Draft Assistant `/draft` + shared `/draft/:shareId`, Tier List `/tier-list` + shared `/tier-list/:shareId`, Counter Pick `/counter-pick`, Combo `/combo`, Matchup `/matchup`, Macro Planner `/macro` + Community `/macro/community` + shared `/macro/:shareId` |
| ข้อมูลเกม | ฮีโร่ `/heroes` + `/heroes/:slug`, Item Build `/build` + detail `/build/view/:id` + editor `/build/edit/:id`, คลังข้อมูลเกม `/game-data` + `/game-data/:kind/:key`, Patch Notes `/patch-notes` |
| วิเคราะห์และเรียนรู้ | สถิติ `/stats`, วิเคราะห์เกม `/matches` 🔒, คู่มือ `/learn` + detail `/learn/:slug` + create/edit/my 🔒 |
| ของฉันและบัญชี | รายการโปรด `/favorites` 🔒, ตั้งค่า `/settings`, โปรไฟล์ `/profile` 🔒, การแจ้งเตือน `/notifications` 🔒, ฟีด `/feed` 🔒, เชื่อม Discord `/discord/link`, แอดมิน `/admin` 🔒 (ตรวจ role ใน AdminHub/RLS) |
| ชุมชนและโปรไฟล์สาธารณะ | หาเพื่อน `/find-friend` 🔒, โปรไฟล์ `/players/:id` และ `/:handle`, legacy alias `/u/:handle` |
| Auth และข้อมูลกฎหมาย | `/login`, `/register`, `/forgot-password`, `/reset-password`, `/privacy`, `/terms`, `/disclaimer`, `/data-sources`, `/community-guidelines`, `/contact`, fallback `*` |

🔒 = ห่อด้วย `RequireAuth` · รายการ route ทั้งหมดอยู่ใน `src/App.tsx`

---

## 2. Tech stack และโครงสร้างโฟลเดอร์

React 18 · TypeScript (strict) · Vite 6 · React Router 7 · **Tailwind CSS v4** (ผ่าน `@tailwindcss/vite`, ยังอ่าน `tailwind.config.ts` ด้วย `@config`) · `tailwindcss-animate` · Radix UI (dialog, dropdown-menu, select, tabs, toast, tooltip, progress, slot) · Lucide React · `clsx` + `tailwind-merge` (`cn()`) · Supabase (Postgres, Auth, RLS, Edge Functions) · Vercel (hosting, `/api/*` functions) · Cloudflare R2

| Path | หน้าที่ |
|---|---|
| `src/pages/*` | หน้าระดับ route (named export) |
| `src/features/<feature>/*` | UI และ logic เฉพาะฟีเจอร์ (draft, tierlist, matches, heroes, build, community, coach, admin …) |
| `src/components/ui/*` | Primitive แบบ shadcn ใช้ทั้งแอป |
| `src/components/layout/*` | Shell, nav, footer, EmptyState / ErrorState / PageLoadingState / Skeleton |
| `src/components/*.tsx` | คอมโพเนนต์โดเมนที่ใช้ร่วมกัน (HeroIcon, RankBadge, UserAvatar, CoachText …) |
| `src/layouts/AppShell.tsx` | กรอบแอป: Sidebar, Header, Outlet, Footer, BottomNav, Drawer, Coach FAB, Announcement popup |
| `src/services/*` | data access (Supabase) + cache |
| `src/lib/*` | utility: `cn`, `ttlCache`, `supabase`, `rank`, `siteConfig`, `share-image/*` |
| `src/hooks/*` | `useAsync`, `usePersistedState`, `useFavorites`, `useDocumentMeta`, `usePatchUnread` |
| `src/types/*` | domain types (`hero.ts`, `match.ts`, …) |
| `api/*` | Vercel functions: `sb.ts` (CDN proxy สำหรับตารางสาธารณะ), `share-meta`, `share-image`, `hero-meta`, `upload` (R2) |
| `supabase/migrations/*` | migration (`YYYYMMDDHHMMSS_desc.sql`) · `supabase/functions/*` = Edge Functions |
| `tests/**/*.test.ts` | `node:test` หลายไฟล์อ่าน source เพื่อตรวจกติกา (CSP, cache, nav, SEO, design system ใน `tests/ui/`) |

Import alias: `@/` = `src/`

---

## 3. Design tokens

### 3.1 สี (แหล่งจริง: `src/index.css` `:root` + `tailwind.config.ts`)

| Token | Class | Hex | ใช้กับ |
|---|---|---|---|
| `--bg` | `bg-bg` | `#0A0B0E` | พื้นหลังหน้า, `theme-color` |
| `--bg-surface` | `bg-bg-surface` | `#14161B` | การ์ด, แผงตัวกรอง, Sidebar, ช่องกรอก |
| `--bg-raised` | `bg-bg-raised` | `#1C1F26` | กล่องย่อยในการ์ด, hover, skeleton, ปุ่ม secondary |
| `--border` | `border-border` | `#262A33` | เส้นขอบทุกชนิด |
| `--text` | `text-text` | `#F2F3F5` | ข้อความหลัก |
| `--text-muted` | `text-text-muted` | `#8B909B` | คำอธิบาย, label รอง |
| `--text-faint` | `text-text-faint` | `#7D838F` | caption, placeholder, ไอคอนรอง |
| `--accent` | `text-accent` / `bg-accent` | `#E8A33D` | **ทอง** สีแบรนด์: active, primary action, focus ring, Pick Rate |
| `--accent-fg` | `text-accent-fg` | `#0A0B0E` | ตัวอักษรบนพื้น accent |
| `--rift` | `text-rift` / `bg-rift` | `#4C8DFF` | ฟ้า utility: ทีมฝั่งน้ำเงินใน Match/OCR (คู่กับ `loss` = ฝั่งแดง), ป้ายปรับสมดุลแบบ adjust, insight ระดับ “ข้อสังเกต”, แถบดาเมจกายภาพ |
| `--win` | `text-win` | `#3DD68C` | ชนะ, สำเร็จ, Win Rate, จุดแข็ง |
| `--warn` | `text-warn` / `bg-warn/10` / `border-warn/40` | `#FBBF24` | คำเตือนที่ยังไม่ใช่ error: ยังไม่ได้บันทึก, เวลาใกล้หมด, ข้อจำกัด Global BP, ทีมยังขาดอะไร (เพิ่มใน V1.1.6 แทน `amber-*` / `yellow-*`) |
| `--loss` | `text-loss` / `bg-loss` | `#E5484D` | แพ้, error, Ban Rate, destructive, badge แจ้งเตือน, ทีมฝั่งแดง |
| `--loss-fg` | `text-loss-fg` | `#FF8589` | ตัวอักษรแดงอ่านง่ายบนพื้น `bg-loss/10` (ปุ่ม destructive) |

**ความโปร่งใสใช้ผ่าน alpha** เช่น `bg-accent/10`, `border-accent/40`, `bg-loss/5`, `border-border/80` (token เป็น `rgb(var(--x) / <alpha-value>)`)

**สี Tier** (ใช้ผ่าน `<Badge tier="S+">` เท่านั้น):

| Tier | Class | Hex |
|---|---|---|
| S+ | `bg-tier-sp` | `#DC2626` |
| S | `bg-tier-s` | `#F97316` |
| A | `bg-tier-a` | `#EAB308` |
| B | `bg-tier-b` | `#22C55E` |
| C | `bg-tier-c` | `#3B82F6` |

**สีความหมายของสถิติ** (ตาม Hero Detail): Win Rate = `text-win` · Pick Rate = `text-accent` · Ban Rate = `text-loss` · ไม่มีข้อมูล = `N/A` สีปกติ

> Canvas (รูปแชร์) อ่านคลาส Tailwind ไม่ได้ จึงมีสีซ้ำใน `src/lib/share-image/theme.ts` (`COLORS`, `TIER_COLORS`) ถ้าแก้ token ต้องแก้ที่นั่นด้วย

### 3.2 Theme

ตั้งแต่ 1.5.0 มี 3 แบบ: **ตามระบบ (ค่าเริ่มต้น) / มืด / สว่าง** เลือกได้ใน Settings (spec: `docs/superpowers/specs/2026-11-30-light-theme-design.md`)

- **ธีมสว่าง = สลับค่า token** ใน `[data-theme="light"]` (`src/index.css`) คอมโพเนนต์ไม่ต้องรู้ว่าเป็นธีมไหน ค่าสีสว่างอยู่ในตารางนี้:

| Token | มืด | สว่าง |
|---|---|---|
| `--bg` / `--bg-surface` / `--bg-raised` | `#0A0B0E` / `#14161B` / `#1C1F26` | `#F2F4F7` / `#FFFFFF` / `#EBEEF3` |
| `--border` | `#262A33` | `#DCE0E6` |
| `--text` / `--text-muted` / `--text-faint` | `#F2F3F5` / `#8B909B` / `#7D838F` | `#111318` / `#525A68` / `#646A77` |
| `--accent` / `--accent-fg` | `#E8A33D` / `#0A0B0E` | `#945E0C` / `#FFFFFF` |
| `--rift` / `--win` / `--warn` / `--loss` / `--loss-fg` | (ตาม 3.1) | `#205FEB` / `#147A3A` / `#AB4F09` / `#CC2121` / `#B91C1C` |
| `--shadow-card` | เงาเดิม + inset highlight | เงาเทาอ่อน ไม่มี inset |
| `--sheen` | ขาว | หมึก `#111318` (ใช้แทน `white/5`, `white/10`: `bg-sheen/5`, `border-sheen/10`) |

- สีตัวอักษรสว่างทุกตัวต้องได้อย่างน้อย 4.6:1 บนพื้นทุกแบบ (`tests/ui/lightTheme.test.ts`) ถ้าแก้ค่า ต้องให้เทสต์ผ่าน
- ธีมถูกตั้งก่อน paint ใน `index.html` ด้วยกติกาเดียวกับ `src/features/settings/preferences.ts` (`readThemeMode`, `resolveTheme`, `setThemeMode`) ถ้าแก้สคริปต์นั้น **ต้องอัปเดต sha256 ใน CSP ของ `vercel.json`** (`tests/security/csp.test.ts` บอกค่าใหม่)
- ข้อยกเว้นที่ใช้สีนอก token ได้ (ต้องอยู่ในรายชื่อ `REVIEWED_COLOR_FILES` ของ `tests/ui/designSystem.test.ts` พร้อมเหตุผล): ตัวอักษรขาวบนพื้นสีเข้มอิ่ม (tier, `bg-loss`) · ปุ่มเลื่อนสวิตช์ · สีแบรนด์ (Google, ธง, แอปติดต่อ) · สีข้อมูล (สาย enchantment, สีรูน) · พื้นที่ที่เป็นภาพ (แบนเนอร์โปรไฟล์, PiP) · เอฟเฟกต์เทศกาล ส่วนฉากหลังมืด `bg-black/NN` และเงา `rgba(0,0,0,…)` ใช้ได้ทั้งสองธีม
- ไอคอน Role / Lane สีขาว: `FilterIcon` ใส่คลาส `icon-mono` แล้วธีมสว่างกลับสีให้ **ห้ามใส่กับภาพฮีโร่หรือไอเทม**
- สีข้อมูลที่ใช้เป็นตัวอักษร (effect tag, `text-tier-s`, `text-tier-c`) และ gradient ทองของหน้าแรก มีค่าเฉพาะธีมสว่างใน `src/index.css`
- รูปแชร์ (canvas), สี manifest ของ PWA และแอป Android ยังเป็นธีมมืด
- ประวัติ: ธีมสว่างรุ่นแรกถูกถอดใน V1.1.2 (`docs/V1.1.2-theme-fallback.md`) เพราะคอมโพเนนต์หลายตัวคิดว่าพื้นมืดเสมอ รุ่น 1.5.0 แก้ด้วย token ชุดเดียว + ไล่ตรวจทุกไฟล์ + เทสต์กันไว้

### 3.3 Typography

- ฟอนต์โหลดจาก Google Fonts แบบไม่ block render (`index.html`):
  - **Display**: `font-display` = Kanit 500/600/700 ใช้กับ h1–h4 อัตโนมัติ (`@layer base`), ชื่อการ์ด, ตัวเลขเด่น
  - **Body**: `font-body` = IBM Plex Sans Thai 400/500/600 เป็นค่าเริ่มต้นของ `body`
- ถ้าจะใช้น้ำหนักอื่น (เช่น Kanit 400) ต้องเพิ่มใน URL ฟอนต์ก่อน ไม่อย่างนั้นเบราว์เซอร์จะสังเคราะห์ตัวหนาหรือบางเอง

| บทบาท | Class มาตรฐาน |
|---|---|
| Page title (h1) หน้าเครื่องมือ/รายการ/บัญชี | `font-display text-xl font-semibold sm:text-2xl` |
| Page title หน้า catalog/ข้อมูล (Item Build, คลังข้อมูลเกม, ติดต่อเรา, ตั้งค่า, Legal, Maintenance) | `font-display text-2xl font-semibold sm:text-3xl` |
| Page title หน้าแอดมิน (แต่ละโหมดใน `/admin`) | `font-display text-2xl font-semibold tracking-tight` (sub-view ฟอร์มใช้ `text-xl`) |
| Page title หน้ารายละเอียด/editor, auth card, Home, Patch Notes | ออกแบบเฉพาะหน้า (ดูไฟล์หน้านั้น) ไม่ต้องบังคับให้เหมือนกัน |
| คำอธิบายใต้ h1 | `max-w-2xl text-sm leading-relaxed text-text-muted` |
| Section title (h2) | `font-display text-base font-semibold` (ใช้มากที่สุด) |
| Card title | `<CardTitle>` = `font-display text-base font-semibold leading-tight` |
| Body | `text-sm` (+ `text-text-muted` สำหรับข้อความรอง) |
| Meta / caption | `text-xs text-text-faint` |
| Caption เล็กสุด (แหล่งข้อมูล, ใต้สถิติ) | `text-[11px] text-text-faint` (ห้ามเล็กกว่า 10px) |
| Group label ใน nav | `text-xs font-semibold tracking-[0.1em] text-text-faint` |
| ตัวเลขในตารางหรือตัวนับ | เพิ่ม `tabular-nums` |
| **ชื่อฮีโร่ในการ์ดหรือลิสต์** | `font-normal` (ไม่ใช้ `font-display`) |

### 3.4 Radius

| Class | ค่า | ใช้กับ |
|---|---|---|
| `rounded-card` | 14px | `Card`, EmptyState/ErrorState, dialog, HeroCard (มาตรฐานของการ์ด) |
| `rounded-2xl` | 16px | แผงใหญ่ (tab bar แอดมิน, auth form, แผงตัวกรองบางหน้า) |
| `rounded-xl` | 12px | แผงตัวกรอง (มาตรฐาน), hero section ของหน้ารายละเอียด, nav item |
| `rounded-lg` | 8px | Button, Input, Select, Textarea, กล่องย่อยในการ์ด |
| `rounded-md` | 6px | HeroIcon, Badge |
| `rounded-full` | — | FilterChip, avatar, badge ตัวนับ |

### 3.5 Shadow / Elevation

- `shadow-card` = inset highlight บาง ๆ + เงาลึก ใช้กับ `Card`
- Popover / Select / Tooltip ใช้ `shadow-xl` · dialog ใช้ `shadow-card` หรือ `shadow-2xl`
- Header และ BottomNav ใช้พื้นโปร่ง + `backdrop-blur` (`bg-bg/90`, `bg-bg-surface/95`)

### 3.6 Layout และ spacing

- `AppShell` จำกัดความกว้างที่ `max-w-6xl` และ padding `px-4 sm:px-5 lg:px-6`, `pt-4 lg:pt-6` อยู่แล้ว **หน้าไม่ต้องใส่ padding นอกสุดเอง**
- ความกว้างภายในหน้า: หน้าเครื่องมือหรือรายการทั่วไป `max-w-5xl` · หน้ากว้าง (Admin, Home) `max-w-6xl` · Tier List และ Draft Assistant ใช้ความกว้างเต็มของ shell (board/ดราฟต์ต้องการพื้นที่) · ฟอร์ม auth `max-w-sm` / `max-w-md` · dialog `max-w-sm` / `max-w-md`
- ระยะห่างแนวตั้งระหว่าง section `space-y-5` (หรือ `space-y-5 sm:space-y-6`) · ในการ์ด `space-y-3` / `space-y-4`
- Padding แผงหรือการ์ด: `p-3 sm:p-4` (การ์ดใช้ `CardHeader` `p-4 pb-2` / `CardContent` `p-4 pt-2`)
- Breakpoints (Tailwind default): `sm` 640 · `md` 768 · **`lg` 1024 = Sidebar โผล่ / BottomNav หาย** · `xl` 1280
- Grid ไอคอนฮีโร่: `grid grid-cols-5 gap-2 sm:grid-cols-6 sm:gap-3 md:grid-cols-7 xl:grid-cols-8`

### 3.7 Motion

- ใช้ `tailwindcss-animate` (`animate-in fade-in-0 zoom-in-95`) สำหรับ popover/dialog และ `transition-colors` สำหรับ hover
- ต้องเคารพ reduced motion ทั้ง 2 ทาง: `prefers-reduced-motion` และ `html[data-reduce-motion="true"]` (ตั้งได้ในหน้า Settings) ซึ่ง `index.css` จัดการ animation/transition ให้แล้ว animation ที่เพิ่มเองต้องเป็นแบบที่จบได้ (finite) หรือปิดได้ใน media query
- คลาส `home-*` (`home-gold-text`, `home-cta`, `home-glow`, `home-float` …) **ใช้เฉพาะหน้า Home** ห้ามนำไปใช้หน้าเครื่องมือ
- `animate-dot-jump` / `<EllipsisJump>` สำหรับสถานะกำลังคิด (เช่น Coach AI)

### 3.8 Z-index

`z-10` ซ้อนในการ์ด · `z-20` · `z-30` Header / BottomNav · `z-40` · `z-50` Drawer / Dialog / overlay · `z-[100]` Select content · `z-[10000]` Tooltip
ห้ามตั้งค่า z ใหม่เกิน `z-50` ถ้าไม่จำเป็น เพราะ Drawer ต้องอยู่เหนือ Coach FAB (มีเทสต์ใน `tests/security/drawerCoach.test.ts`)

### 3.9 ไอคอน

- **Lucide React เท่านั้น** (ยกเว้นไอคอนแบรนด์ใน `HeroHelmetIcon`, `GoogleIcon`, `CoachIcon`)
- ป้ายผู้สนับสนุน (`SupporterBadge`) เป็นรูปแบรนด์ (WebP) ไม่ใช่ Lucide: รูปเล็ก 16px ฝังใน bundle ด้วย `?inline` (ไม่มี request) · รูปใหญ่ใน popover โหลดจาก R2 `/v1/supporter-badge-192.webp` เฉพาะตอนเปิด
- ขนาด: `h-4 w-4` ค่าเริ่มต้น (ใช้มากสุด) · `h-3.5 w-3.5` ในชิปหรือข้อความเล็ก · `h-5 w-5` nav หรือปุ่ม icon · `h-8 w-8` + `strokeWidth={1.5}` ใน EmptyState
- ไอคอนตกแต่งใส่ `aria-hidden="true"` · ปุ่มที่มีแต่ไอคอนต้องมี `aria-label` ภาษาไทย

---

## 4. App shell และ navigation

```
<AppShell>
 ├─ Sidebar (lg+, w-[17rem], sticky)       ── เมนูกลุ่มตาม §1
 ├─ Header (sticky h-14 / lg:h-16)         ── ☰ (มือถือ) · RankToggle · NotificationBell · Avatar menu
 ├─ <main> max-w-6xl
 │    key={rank:proSource}                 ── สลับแรงก์ = remount หน้า
 │    ErrorBoundary(resetKey=pathname) → Suspense(PageLoadingState) → <Outlet/>
 ├─ Footer (อยู่ใน flow ปกติ มี padding กัน BottomNav)
 ├─ BottomNav (< lg): หน้าแรก · Tier List · Draft Assistant · สถิติ · เพิ่มเติม(Drawer)
 ├─ MobileDrawer
 ├─ CoachFabLoader (เฉพาะหน้าที่ลงทะเบียน quick chat)
 ├─ AnnouncementPopup
 └─ WhatsNewPopup (หลังประกาศปิดแล้ว)
```

- **Breadcrumb / ปุ่มย้อนกลับ**: หน้าลูกหรือหน้านอกเมนูหลักห่อด้วย `<WithNav crumbs={[HOME, …]} fallback="/parent">` ที่ระดับ route ใน `App.tsx` (ใช้ `PageNav` ข้างใน) **ไม่ต้องใส่ breadcrumb ในไฟล์หน้า**
- **เมนูมีที่เดียว**: `src/components/layout/nav.tsx` (`navGroupsFor(isAdmin)` + `NavItemBadge`) ทั้ง Sidebar และ MobileDrawer อ่านจากไฟล์นี้ (V1.1.6) BottomNav fix ไว้ 4 ช่อง + เพิ่มเติม (ไม่เพิ่มช่อง)
- **ขนาดตัวอักษรในเมนูต้องไม่หดตอนเปิดโมดอล / Coach AI**: `<aside>` ของ Sidebar และแผงของ MobileDrawer ใส่ `[text-size-adjust:none] [-webkit-text-size-adjust:none]` (สืบทอดลงทุกเมนู) · เมนูที่เป็น `<button>` ล็อกขนาดแบบ `InstallAppButton` / `WhatsNewButton`: `[font-size:14px!important] [line-height:20px!important]` + ป้ายข้อความ `whitespace-nowrap` (เทสต์ `tests/ui/menuTextSize.test.ts`)
- **เลขแดงของแอดมิน**: เมนู “แอดมิน” แสดงผลรวมทุกคิว (ข้อความติดต่อ, Verified Rank, รีวิว Coach AI, รายงาน Community) และแท็บใน /admin แยกเลขของแต่ละคิว ทั้งหมดมาจาก `useAdminMenuCounts` (RPC `admin_menu_counts` ครั้งเดียว แชร์กันภายใน 3 วินาที ไม่ poll) · หน้าแอดมินที่เปลี่ยนสถานะคิวต้อง `dispatchEvent(new Event(ADMIN_COUNTS_CHANGED))` · คิวใหม่: เพิ่มใน RPC + `adminMenuCounts.ts` + `TAB_BADGE` ใน AdminHub
- **มีอะไรใหม่** (`src/features/whatsNew/`): popup เด้งเองครั้งเดียวต่อเวอร์ชัน (คนที่เปิดเว็บครั้งแรกไม่เห็น) และเปิดย้อนหลังได้จากปุ่ม “มีอะไรใหม่” ต่อจาก “ตั้งค่า” ในกลุ่มของฉัน (Sidebar และ MobileDrawer) · ไม่มี request: โน้ตอยู่ใน `releases.ts` จำเวอร์ชันที่เห็นแล้วใน `localStorage` · popup ที่เด้งตอนเปิดเว็บต้องรอ `popupGate` (ประกาศตัดสินใจและปิดแล้ว) ห้ามเด้งซ้อนกัน · ข้อความเรื่องบริจาคใส่ `hideInAndroidApp: true`
- Active state ของเมนู: `border-l-2 border-l-accent bg-accent/10 font-medium text-accent` (Sidebar) / `border-t-2 border-accent text-accent` (BottomNav)
- **Rank bucket** (`src/lib/rank.ts`): `all` = ทุกแรงก์, `high` = Commander ขึ้นไป, `pro` = แหล่ง Pro ล่าสุด (Liquipedia) อ่านค่าด้วย `useRank()` และใส่ `?rank=` ใน URL แชร์ได้
- Safe area: `body` และ BottomNav ใช้ `env(safe-area-inset-*)` แล้ว ถ้าทำแถบ fixed ใหม่ต้องเว้น safe area เอง
- `img { pointer-events: none }` ทั้งแอป (กันกดค้างบันทึกรูป) **รูปที่กดได้ต้องห่อด้วย `<Link>` หรือ `<button>`** ไม่ใส่ onClick ที่ `<img>`

---

## 5. Component catalog

### 5.1 Primitives — `src/components/ui/`

| Component | API สำคัญ | หมายเหตุ |
|---|---|---|
| `Button` | `variant`: `primary` · `secondary` (default) · `outline` · `ghost` · `destructive` / `size`: `sm`(h-9) · `md`(h-11, default) · `lg`(h-12) · `icon`(44×44) | `type="button"` เป็นค่าเริ่มต้น **1 primary ต่อกลุ่ม action** |
| `Input` | props ของ `<input>` + `ref` | `h-11`, `text-base sm:text-sm` (16px บนมือถือ กัน iOS ซูม **ห้ามลด**) · ถ้าวางบนการ์ด `bg-bg-surface` ใส่ `className="bg-bg"` ให้ช่องตัดกับพื้น |
| `Textarea` | `rows` (default 3) | `min-h-24` (ใน dialog เล็กใส่ `min-h-0`), `text-base sm:text-sm` เหมือน Input (V1.1.6) |
| `Select` | ใช้แบบ native: `<Select value onChange><option value="">…</option></Select>` | Radix ข้างใน แต่ API เหมือน `<select>` (`event.target.value`) |
| `SearchField` | `value`, `onChange(string)`, `placeholder`, `ariaLabel`, `inputType`, `className` | ไอคอนค้นหา + ปุ่มล้าง (`SearchClearButton`) สูง 44px |
| `FilterChip` | `active`, `onClick`, `label`, `icon?`, `showLabel?`, `size` `sm`/`md` | `aria-pressed`, active = `bg-accent text-accent-fg` · ปุ่มที่ semantic ต่างกัน (เช่น `role="tab"`) ใช้ `filterChipClass(active, size)` จากไฟล์เดียวกัน ห้ามเขียนคลาสชิปเอง |
| `Badge` | `tier="S+"…"C"` หรือ `difficulty="easy/medium/hard"` หรือไม่ใส่ (neutral) | สี tier มีที่นี่ที่เดียว |
| `Card`, `CardHeader`, `CardTitle`, `CardContent` | — | `rounded-card border bg-bg-surface shadow-card` |
| `ConfirmDialog` | `open`, `onOpenChange`, `title`, `description`, `confirmLabel`, `destructive`, `busy`, `onConfirm` | ใช้ก่อนทำสิ่งที่ย้อนกลับไม่ได้ โฟกัสเริ่มที่ “ยกเลิก” |
| `useToast()` | `toast.success()` / `.error()` / `.info()` | แจ้งผลของการกระทำ (ดู 6.8) |
| `Tooltip*` | Radix | ไม่มี provider ระดับแอป ต้องครอบ `TooltipProvider` เองในหน้า (ดู `AdminDashboard.tsx`) |
| `DropdownMenu*` | Radix | เมนู ⋯, เมนูบัญชี |
| `Popover` | `open`, `onOpenChange`, `trigger`, `align` | — |
| `Progress` | `value` 0–100, `barClassName` | แถบสูง 1.5 สี accent |
| `DatePicker`, `DateRangePicker`, `DateTimePicker`, `Calendar` | — | ใช้แทน `<input type="date">` (หน้าแอดมิน และตัวกรองช่วงเวลาใน Matches) |

### 5.2 สถานะหน้า — `src/components/layout/`

| Component | ใช้เมื่อ |
|---|---|
| `Skeleton` (`className` กำหนดขนาด) | กำลังโหลด ให้ขนาดใกล้ของจริงเพื่อลด layout shift |
| `PageLoadingState` | fallback ของ Suspense ระดับ shell (ไม่ต้องเรียกเอง) |
| `ErrorState message onRetry` | โหลดล้มเหลว (`role="alert"`) หัวข้อคือ “โหลดข้อมูลไม่สำเร็จ” |
| `EmptyState icon title description` | ได้ผลแต่ว่าง หรือกรองแล้วไม่เจอ (`role="status"`) |

### 5.3 คอมโพเนนต์โดเมนที่ต้องใช้ซ้ำ

| Component | Path | ใช้ทำอะไร |
|---|---|---|
| **`HeroIcon`** | `components/HeroIcon.tsx` | ไอคอนฮีโร่ทุกที่: lazy, CORS-consistent cache, fallback ตัวย่อ ใส่ `eager` เฉพาะรูปหลักเหนือ fold และ `decorative` เมื่อมีชื่ออยู่ข้าง ๆ |
| `HeroCard` | `features/heroes/HeroCard.tsx` | การ์ดฮีโร่ใน grid (tier badge, balance badge, แตะ 2 ครั้ง = favorite) |
| `RoleFilterRow` / `LaneFilterRow` / `PhaseFilterRow` | `features/heroes/HeroFilters.tsx` | แถวชิปกรองฮีโร่ (ชื่อ ไอคอน และลำดับมาจาก DB) |
| `useHeroFilters(scope)` + `HeroFilterBar` | `features/heroes/HeroFilterBar.tsx` | state กรอง role/lane/phase จำค่าต่อหน้า (ใช้กับหน้าที่ต้องเลือกฮีโร่) |
| `useFilterLabels()` | `features/heroes/HeroFilters.tsx` | ชื่อตำแหน่งหรือเลนสำหรับแสดงนอกชิป |
| `HeroBalanceBadge` | `features/balance/` | ป้ายบัฟ/เนิร์ฟ มุมขวาล่างของไอคอนฮีโร่ |
| `FavoriteButton` | `features/favorites/` | ปุ่มหัวใจ |
| `LaneIcon`, `FilterIcon` | `components/` | ไอคอนเลนหรือตำแหน่งจาก DB |
| `RankBadge`, `VerifiedBadge`, `UserAvatar`, `CreatorIdentity` | `components/` | ตัวตนผู้ใช้ใน community/profile |
| `SupporterBadge` | `components/SupporterBadge.tsx` | ป้าย “ผู้สนับสนุน” (บริจาคเท่าไรก็ได้ ได้ถาวร ไม่มีสิทธิพิเศษ) วางต่อจาก `VerifiedBadge` · `size="sm"` 16px / `"lg"` หัวโปรไฟล์ · แถวที่ทั้งแถวเป็นลิงก์ (Feed, การแจ้งเตือน) ใช้ `interactive={false}` · ค่ามาจาก RPC (`is_supporter`, `author_is_supporter`, `actor_is_supporter`) ผ่าน `readSupporterFlag()` ห้าม query ตาราง `supporters` จาก client |
| `EffectTagList` / `EffectTagBadge` | `components/` | แท็กเอฟเฟกต์สกิลหรือไอเทม (สีจากแอดมิน, inline style) |
| `CoachText`, `CoachFeedback`, `CoachIcon` | `components/` | แสดงคำตอบ Coach AI (markdown แบบปลอดภัย), feedback, ไอคอน · การถามใช้ Coach FAB (`features/coach/`) ผ่าน `useCoachQuickChats` |
| `LazySection` | `components/` | เลื่อนการ mount หรือยิง request ของ section ใต้ fold |
| `Modal` | `features/community/Modal.tsx` | legacy dialog ของ Draft / Tier List; ยังขาด focus trap / focus restore — งานใหม่ห้ามใช้ และควรย้าย flow เดิมไป Radix Dialog. `AdminGameData.tsx` ยังมี custom modal อีกชุดที่ต้องย้ายด้วย. `MobileDrawer` ต้องใช้ Radix Dialog เพื่อให้มี focus lifecycle ครบ |
| `confirmDialog()` | `features/community/confirm.tsx` | confirm แบบ Promise ใช้ได้ทุกหน้า (`await confirmDialog({ title, message, confirmLabel, danger })`) · `ConfirmHost` ถูก mount ใน AppShell ครั้งเดียวแล้ว **ห้าม mount ซ้ำในหน้า** |
| `timeAgo()` | `lib/timeAgo.ts` | เวลาสัมพัทธ์ภาษาไทยชุดเดียวทั้งแอป (`features/community/format.ts` re-export) |
| `Switch` | `features/community/Switch.tsx` | toggle เปิด/ปิด (`role="switch"`) เช่น Public/Private, Global BP |
| `ShareLinkButton`, `ShareImageButtons`, `PublishShareDialog` | `features/share/` | แชร์ลิงก์หรือรูป (รูปวาดด้วย `lib/share-image`) |

---

## 6. Patterns

### 6.1 Page template (หน้ารายการหรือเครื่องมือ)

```tsx
import { useMemo, useState } from "react";
import { Swords } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { useAsync } from "@/hooks/useAsync";
import { getThings } from "@/services/things";

export function Things() {
  const things = useAsync(() => getThings(), []);
  const [query, setQuery] = useState("");
  const filtered = useMemo(
    () => (things.status === "success" ? things.data.filter((t) => t.name.toLowerCase().includes(query.toLowerCase())) : []),
    [things, query]
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="space-y-1">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">ชื่อหน้า</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-text-muted">หน้านี้ช่วยผู้เล่นทำอะไร (1 ประโยค)</p>
      </header>

      <section aria-label="ค้นหาและกรอง" className="space-y-3 rounded-xl border border-border bg-bg-surface p-3 sm:p-4">
        <SearchField value={query} onChange={setQuery} placeholder="ค้นหาชื่อ" ariaLabel="ค้นหาชื่อ" className="w-full sm:max-w-md" />
        {/* แถว FilterChip */}
      </section>

      {things.status === "loading" && <Skeleton className="h-40" />}
      {things.status === "error" && <ErrorState message={things.message} onRetry={things.refetch} />}
      {things.status === "success" && filtered.length === 0 && (
        <EmptyState icon={Swords} title="ไม่พบรายการที่ตรงเงื่อนไข" description="ลองล้างตัวกรองหรือค้นหาด้วยคำอื่น" />
      )}
      {things.status === "success" && filtered.length > 0 && (
        <section aria-label="ผลลัพธ์" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">ผลลัพธ์</p>
            <p className="text-xs tabular-nums text-text-faint">{filtered.length} / {things.data.length}</p>
          </div>
          {/* grid / list */}
        </section>
      )}
    </div>
  );
}
```

ตัวอย่างอ้างอิงในโค้ดจริง: `src/pages/Heroes.tsx` (รายการ), `src/pages/HeroDetail.tsx` (รายละเอียด), `src/pages/Combos.tsx` (แท็บ + ค้นหา + ปุ่มสร้าง)

### 6.2 Header ที่มี action หรือแท็บด้านขวา

```tsx
<div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
  <div className="min-w-0">
    <h1 className="font-display text-xl font-semibold sm:text-2xl">Counter Pick</h1>
    <p className="mt-1 text-sm text-text-muted">…</p>
  </div>
  <div className="flex w-fit gap-2" role="tablist" aria-label="หมวด …">{/* FilterChip */}</div>
</div>
```

### 6.3 หน้ารายละเอียด (detail)

- บนสุดคือ hero section: `flex items-center gap-4 rounded-xl border border-border bg-bg-surface p-3 sm:gap-5 sm:p-5` รูปใหญ่ (`HeroIcon eager`) + h1 + badge + meta 1 บรรทัด
- ต่อด้วยตัวเลขสถิติ (`grid grid-cols-3 gap-2 sm:gap-3`) + caption แหล่งข้อมูล
- เนื้อหาแต่ละส่วนเป็น `<Card>` แยกกัน · บนจอ `lg` จับการ์ดคู่ที่เกี่ยวกันใส่ `grid gap-5 lg:grid-cols-2 lg:items-start`
- section ที่ไม่มีข้อมูล **ให้ซ่อนทั้งการ์ด** หรือแสดงข้อความ empty สั้น ๆ ในการ์ด ห้ามแสดงการ์ดว่างเปล่า
- section หนัก ๆ ใต้ fold (comments, combos, videos) ห่อด้วย `LazySection`

### 6.4 การเลือก control (จาก `docs/ux-ui-audit-2026-11.md`)

| สถานการณ์ | ใช้ |
|---|---|
| 2–5 ตัวเลือกสั้น ๆ ที่สลับบ่อย (role, lane, tier, sort, แท็บหมวด) | แถว `FilterChip` (`aria-pressed`) |
| 6+ ตัวเลือก, label ยาว, หรือที่บนมือถือแคบ | `Select` |
| ตัวเลือกจำนวนมากที่ต้องค้นหา (ฮีโร่, ไอเทม) | `SearchField` + list/grid หรือ combobox |
| แท็บที่เปลี่ยนเนื้อหาหน้า | `role="tablist"` + ชิป (`role="tab"` + `aria-selected` ถ้าทำ tab จริง) |
| บันทึก ลบ เผยแพร่ เลือกฮีโร่ | `Button` ห้ามใช้ FilterChip |
| เปิด/ปิด | `Switch` |

- ลำดับในแผงกรอง: **ค้นหา → ตัวกรองหลัก → sort**
- แถวชิปบนมือถือ: เลื่อนแนวนอน `flex gap-2 overflow-x-auto no-scrollbar` (หรือ `-mx-4 px-4` ให้ชนขอบจอ) อย่าให้ขึ้นบรรทัดจนแตกเป็นเศษ
- กดชิปที่ active ซ้ำ = ล้างตัวกรอง (ค่า `null`) ตามแบบ HeroFilters
- แท็บหรือตัวกรองที่ควรแชร์ลิงก์ได้ให้เก็บใน URL (`useSearchParams`, `setParams({ tab }, { replace: true })`) ค่าที่จำแค่ในแท็บใช้ `usePersistedState("rovlab:filter:<page>:<name>", null)`

### 6.5 สถานะข้อมูล

- ใช้ `useAsync(fn, deps)` ได้ `status: "loading" | "error" | "success"` + `refetch` (identity คงที่)
- **error ≠ empty**: service ต้อง `throw` เมื่อ query พลาด ห้ามคืน `[]` แล้ว UI ขึ้น “ไม่มีข้อมูล”
- ค่าที่ไม่มีให้แสดง `N/A` หรือ `—` และอธิบายสั้น ๆ ทำไม (เช่น “* ยังไม่มีข้อมูลสถิติ (ทุกแรงก์) สำหรับฮีโร่นี้”)
- refetch แบบไม่กระพริบ: `useAsync(fn, deps, { keepPreviousDataOnRefetch: true })`

### 6.6 Dialog และ confirm

- ลบหรือทำสิ่งที่ย้อนไม่ได้ → `await confirmDialog({ …, danger: true })` ใน handler หรือ `<ConfirmDialog destructive busy>` เมื่อต้องแสดงสถานะกำลังทำในกล่อง **ห้ามใช้ `window.confirm`** (มีเทสต์ `tests/ui/designSystem.test.ts`)
- Dialog บนมือถือ: กว้าง `w-[calc(100%-2rem)]` + `max-w-sm|md` กลางจอ หรือ bottom sheet (`inset-x-0 bottom-0 rounded-t-card max-h-[85vh] overflow-y-auto` แล้วเป็นกลางจอที่ `sm:`)
- Dialog และ mobile drawer ที่บังหน้าอยู่ด้านหลังต้องมี accessible name, trigger ระบุ `aria-expanded`/`aria-controls`, ย้าย focus เข้า, trap Tab/Shift+Tab, ปิดด้วย Esc, ป้องกัน focus ไป background และ restore focus ไป trigger เมื่อปิด; ใช้ Radix Dialog เป็นค่าเริ่มต้น ห้ามสร้าง modal/drawer เองแบบมีแค่ `role="dialog"` หรือ overlay

### 6.7 ฟอร์ม

- label ห่อช่องกรอกแบบหน้า Contact: `<label className="block space-y-2 text-sm font-medium text-text"><span>ชื่อ</span><Input … /></label>` ห้ามใช้ placeholder แทน label (หน้า Login ยังใช้ placeholder อย่างเดียว เป็นข้อยกเว้นเดิม)
- ช่องกรอกใช้ `Input` / `Textarea` / `Select` (สูง 44px) ใส่ `type`, `autoComplete`, `inputMode` ให้ถูก
- error ของฟอร์มแสดงเป็นข้อความ `<p role="alert" className="text-sm text-loss">` ใกล้ช่องหรือปุ่มส่ง ไม่ใช่แค่ขอบแดง
- หน้า auth ใช้ชุดคลาสใน `features/auth/styles.ts` (`inputCls`, `primaryBtnCls`, `outlineBtnCls`)
- ปุ่ม submit ระหว่างส่งให้ `disabled` + `Loader2 animate-spin`

### 6.8 Feedback (Toast)

- `const toast = useToast();` สำหรับ **ผลของการกระทำ** (บันทึก ลบ ส่ง คัดลอก หรือพลาดแล้ว revert)
- รูปแบบข้อความ: สำเร็จ = “…แล้ว” (`บันทึกแล้ว`, `คัดลอกลิงก์แล้ว`) · ล้มเหลว = “…ไม่สำเร็จ” + เหตุผล (`บันทึกไม่สำเร็จ: …`)
- validation ของช่องกรอกยังเป็น inline ไม่ใช้ toast

### 6.9 การแสดงสถิติและตัวเลข

- เปอร์เซ็นต์: `${value.toFixed(1)}%` · จำนวน: `toLocaleString("th-TH")` · ตาราง: `tabular-nums`
- วันที่: `toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })` · เวลาสัมพัทธ์: `timeAgo()` (`lib/timeAgo.ts`)
- ใต้สถิติต้องมี caption แหล่งข้อมูล: `อ้างอิงจากแรงก์ {getRankLabel(rank)} · Patch {patch}` หรือ `… · ข้อมูลจาก Liquipedia` (Pro) ใช้ `text-[11px] text-text-faint`
- ตัวเลขที่ sample น้อยต้องบอก sample size หรือแสดงแบบระวัง ห้ามสรุปเกินข้อมูล

---

## 7. ข้อมูล ประสิทธิภาพ และต้นทุน (Supabase / Cloudflare / Vercel)

### 7.1 Service pattern

```ts
// src/services/things.ts
import { supabase } from "@/lib/supabase";
import { cached, CACHE_TTL_MS } from "@/lib/ttlCache";

const COLS = "id, slug, name, icon_url"; // select เฉพาะที่ใช้ ห้าม select("*")

export function getThings(): Promise<Thing[]> {
  return cached("things:v1", CACHE_TTL_MS, async () => {
    const { data, error } = await supabase.from("things").select(COLS).order("name");
    if (error) throw new Error(error.message); // ล้มเหลวแล้วไม่ถูก cache
    return (data ?? []).map(toThing);
  });
}
```

- `cached(key, ttl, load, keep?)` รวม request ที่วิ่งพร้อมกันเป็นอันเดียว และไม่ cache ค่าที่ล้มเหลว · แอดมิน bypass cache อัตโนมัติ (`useIsAdmin` → `setCacheBypass`)
- จะให้คงอยู่ใน `localStorage` (ข้ามการรีโหลด) ต้องเพิ่ม prefix ใน `PERSISTED_PREFIXES` ของ `lib/ttlCache.ts` **เฉพาะข้อมูลสาธารณะเท่านั้น ห้ามใส่ข้อมูลรายผู้ใช้** และค่าต้องเป็น plain JSON (ไม่ใช่ Map/Set/Date)
- เปลี่ยนรูปร่างข้อมูลที่ persist → bump key (`:v2`)
- ตารางสาธารณะที่อ่านบ่อยวิ่งผ่าน `/api/sb` (CDN cache) อัตโนมัติถ้าอยู่ใน `PROXY_TABLES` (`lib/restProxy.ts`) ต้องตรงกับ `PROXY_TTL` ใน `api/sb.ts` (มีเทสต์)
- **ห้ามเปลี่ยน `HERO_LIST_COLS`** ใน `services/heroes.ts` โดยไม่แก้ prefetch ใน `index.html` และ dataset ใน `api/_publish/core.ts` ให้ตรงทุกตัวอักษร

### 7.2 กติกาลดต้นทุน

- ไม่ยิง request ซ้ำ: ใช้ cache และส่ง data ที่โหลดแล้วลงไปให้ลูก แทนการให้ลูกโหลดซ้ำ
- section ใต้ fold → `LazySection` · ลิสต์ยาว → pagination หรือ “ดูเพิ่ม” · รายละเอียดหนักให้ render เมื่อผู้ใช้เปิด (เช่น MatchCard แสดง 10 ผู้เล่นตอนกางเท่านั้น)
- ห้าม polling ถี่ (notification poll ทุก 15 นาทีเฉพาะตอนแท็บเปิดอยู่ ใช้เป็นเพดาน)
- **รูปทั้งหมดอยู่บน R2** (`assets.rovlab.app`, `immutable`) ห้ามใช้ `supabase.storage` หรือ `/img/` (มีเทสต์ `tests/security/cacheHeaders.test.ts`) อัปโหลดของแอดมินผ่าน `/api/upload` (`lib/r2Upload.ts`) · รูปเดียวกันต้องใช้ URL เดียวกัน (ผ่าน `HeroIcon`) · ข้อยกเว้น: โลโก้ Ko-fi / Easy Donate บนปุ่มบริจาค hotlink จาก CDN ของผู้ให้บริการ (`KOFI_LOGO_URL`, `EASYDONATE_LOGO_URL`) วางตรงบนปุ่มขอบทองตามธีม (โลโก้โปร่งใสแต่ส่วนสีเข้มจะจมพื้นมืด จึงใช้ CSS filter: Ko-fi กลับสีเข้มเป็นสว่าง, Easy Donate เป็นสีขาวล้วน) `loading="lazy"` + `referrerPolicy="no-referrer"` และขึ้นชื่อแทนถ้าโหลดรูปไม่ได้
- asset แบรนด์ใน `/v1/*` เป็น versioned ห้ามแก้ไฟล์เดิม ให้เพิ่มไฟล์ใหม่หรือขึ้น `/v2/`
- Route ใหม่โหลดแบบ lazy เสมอ (`lazyNamed`) ยกเว้น Home
- **สปอนเซอร์/โฆษณาปิดด้วย `SPONSORS_ENABLED = false`** (`lib/siteConfig.ts`) ระหว่างใช้ Vercel Hobby ซึ่งห้ามใช้เชิงพาณิชย์: หน้าแรกไม่โหลดและไม่แสดงสปอนเซอร์กับบล็อก “สนใจลงโฆษณา” และหน้าติดต่อซ่อนหัวข้อโฆษณา การรับบริจาค (Ko-fi, Easy Donate) ทำได้ตามปกติ ห้ามผูกสิทธิพิเศษหรือราคากับการบริจาค
- ห้ามใส่ console log ที่ไม่จำเป็นใน Edge Function หรือ API (Log ingestion มีค่าใช้จ่าย) แต่ต้องคง log ของ error และ security
- **Service worker (`public/sw.js`) ทำแค่หน้า offline ตอนเปิดหน้า (navigation) ไม่ได้** ห้ามเพิ่ม runtime cache ของ JS, รูป, `/api/*`, Supabase หรือ R2 ใน service worker (HTTP cache จัดการอยู่แล้ว และจะทำให้ไฟล์ค้างหลัง deploy) ถ้าแก้ `sw.js` หรือ `public/offline.html` ต้องเปลี่ยน `VERSION` (แก้ `offline.html` แล้วต้องบันทึก hash ใหม่ในเทสต์ด้วย ไม่อย่างนั้นเทสต์จะล้ม) · หน้า offline เป็นไฟล์ static ไม่โหลดไฟล์อื่น มีสคริปต์ได้สองตัว ทั้งคู่ CSP อนุญาตด้วย hash ใน `vercel.json`: สคริปต์ธีมที่คัดลอกจาก `index.html` ทุกตัวอักษร (ตามระบบ / มืด / สว่าง) และสคริปต์ภาษาที่ใช้กฎเดียวกับ `src/i18n/lang.ts` (แก้แล้วต้องเปลี่ยน hash) ข้อความทุกจุดมีทั้งไทยและอังกฤษ แสดงทีละภาษาตาม `<html lang>` ใช้สี token เป็น hex ทั้งสองธีม (`tests/pwa/offlineTheme.test.ts` เทียบกับ `src/index.css`) และไอคอน Lucide `wifi-off` แบบ inline SVG · ปิดฉุกเฉินด้วย env `VITE_DISABLE_SW=1` (มีเทสต์ `tests/pwa/serviceWorker.test.ts`)
- **แอป Android (Google Play)** คือเว็บเดียวกันที่เปิดผ่าน TWA: ปุ่ม/ลิงก์ที่ชวนจ่ายเงินหรือบริจาค (เช่น Ko-fi, Easy Donate) ต้องซ่อนเมื่อ `isAndroidApp()` (`features/pwa/androidApp.ts`) เป็นจริง · ห้ามเก็บสถานะ “เป็นแอป” ใน `localStorage` (TWA ใช้ร่วมกับ Chrome) · ค่าแอปอยู่ที่ `android/twa-manifest.json` (ดู `android/README.md`)

### 7.3 ความปลอดภัย

- สิทธิ์จริงอยู่ที่ **RLS และ RPC ฝั่ง DB** การซ่อนปุ่มใน UI เป็นแค่ UX (`useIsAdmin` ใช้ซ่อนหรือแสดงเมนูเท่านั้น)
- ห้ามใส่ secret ใน `VITE_*` · ห้ามใช้ service-role key ฝั่ง client
- CSP บังคับใช้: **ห้าม inline `<script>` ใหม่ หรือ `onclick=` ใน `index.html`** (ต้องมี hash ใน CSP, มี `tests/security/csp.test.ts`) · ห้าม `dangerouslySetInnerHTML` กับข้อมูลผู้ใช้หรือ AI (ใช้ `CoachText` / `GuideContent`)
- OCR, comment, ข้อความจาก AI ถือเป็น input ที่ไม่น่าเชื่อถือ

---

## 8. เนื้อหาและภาษา (UI copy)

ตั้งแต่ 1.4.0 เว็บมี 2 ภาษา: ไทย (ภาษาหลัก) และอังกฤษ สลับได้ที่ปุ่ม TH/EN บน Header และหน้า Settings (spec: `docs/superpowers/specs/2026-11-29-bilingual-ui-design.md`)

- **Thai-first**, กระชับ อ่านบนมือถือง่าย น้ำเสียงมั่นใจแต่ไม่โอ้อวด ไม่ rank-shaming ไม่ใช้ “การันตีชนะ”, “100%”, “real-time” ถ้าโค้ดไม่ได้ทำแบบนั้นจริง (กฎเดียวกันใช้กับภาษาอังกฤษ)
- **ชื่อฮีโร่ใช้ชื่ออังกฤษในเกม** (`hero.name` / `hero.nameTh` ซึ่งตอนนี้เก็บชื่ออังกฤษ) ชื่อไทย (`thaiName`) ใช้เพื่อค้นหาเท่านั้น · ชื่อไอเทมใช้ชื่ออังกฤษในเกม
- **ข้อความที่เป็นชื่อฮีโร่ ไอเทม สกิลเสริม รูน หรือชื่อแบรนด์ RoV LAB ที่แสดงแยกเป็นของตัวเอง ให้ใส่ `translate="no"`** (เช่น `<span translate="no">{hero.nameTh}</span>`) ทั้งสองภาษา เพื่อไม่ให้ปุ่มแปลของเบราว์เซอร์แปลชื่อเพี้ยน ชื่อที่อยู่กลางประโยคไม่ต้องใส่

### 8.0 สองภาษา: `t()` และ pack คำแปล

- **ข้อความ UI ทุกข้อความผ่าน `t()`** จาก `@/i18n`: เขียนข้อความไทยเป็น key ตรง ๆ เช่น `t("บันทึกแล้ว")` ตัวแปรใช้ `{ชื่อ}`: `t("{n} นาทีที่แล้ว", { n })` ห้ามต่อ string ไทยด้วย `+` หรือ template literal
- คำแปลอังกฤษอยู่ใน `src/i18n/en/<pack>.ts` (key = ข้อความไทย) pack ผูกกับ route ใน `App.tsx` (`lazyNamed(..., "<pack>")`) ข้อความที่ render แรกใช้ (Header, เมนู, AppShell) อยู่ใน `shell` ข้อความที่หลายหน้า lazy ใช้ร่วมกันอยู่ใน `common` (โหลดพร้อม pack ของทุก route) · `tests/i18n/coverage.test.ts` ไม่ผ่านถ้ามีข้อความไทยที่ไม่มีคำแปล คำแปลที่ไม่มีใครใช้แล้ว หรือวางผิด pack (ดูว่าขาดอะไร: `node --experimental-strip-types scripts/i18n-report.ts src/`)
- คนไทยไม่โหลด pack อังกฤษเลย (`t()` คืนข้อความไทยทันที) · สลับภาษา = บันทึกค่าแล้ว reload · bot เห็นภาษาไทยเสมอ และ URL ไม่มี `/en/`
- **ห้ามเรียก `t()` ที่ระดับ module** (นอก function/component) เพราะ pack อังกฤษยังไม่โหลดตอน import ค่าคงที่ไทยระดับ module (เช่น `LABEL = { easy: "ง่าย" }`) เก็บเป็นภาษาไทยไว้ แล้วแปลตอนแสดง: `{t(LABEL[x])}`
- คำไทยเดียวกันแต่ความหมายต่างกัน ใช้ `ctx`: `t("ติดต่อเรา", undefined, "inline")` → key ใน pack คือ `"inline::ติดต่อเรา"`
- ข้อความไทยที่เป็น **ข้อมูล** ไม่ใช่ UI (เทียบค่าจาก DB, คำสั่งที่ส่งให้ AI, type literal) ใส่ comment `// i18n-ignore` ท้ายบรรทัด พร้อมเหตุผลสั้น ๆ
- **ข้อมูลเกมจาก DB ไม่แปล** (สกิล คำอธิบายไอเทม เหตุผล Counter บันทึกการปรับบาลานซ์ Patch Notes): element ที่แสดงข้อความพวกนี้ใส่ `lang="th"` · เนื้อหาที่ผู้ใช้เขียน (ความคิดเห็น คู่มือ โน้ตบิลด์) แสดงตามที่เขียน
- ไฟล์ที่เทสต์ import ตรง (รันด้วย `node --test` ไม่มี alias `@/`) ต้อง import แบบ relative: `import { t } from "../i18n/t.ts"`
- วันที่และตัวเลขใช้ `locale` / `localeOf(lang)` จาก `@/i18n` ห้าม hard-code `"th-TH"` · เวลาแบบ “x นาทีที่แล้ว” ใช้ `timeAgo()`
- Coach AI ตอบตามภาษาที่เลือก (client ส่ง `lang` ไป Edge Function `ai-coach`)

**ภาษาอังกฤษ:** สั้น เรียบง่าย เป็นกันเองแบบคนเล่นเกม อ่านบนมือถือง่ายเหมือนภาษาไทย · toast: “Saved” / “Link copied” · ล้มเหลว: “Couldn't save …” · หน้า legal ภาษาอังกฤษมีบรรทัด “This is a translation. The Thai version is the official one.”

- คำที่ใช้ให้ตรงกันทั้งแอป (จาก `skills/rov-brand-voice` และค่าในโค้ด):

| หมวด | ภาษาไทย | English |
|---|---|---|
| ดราฟต์ | ดราฟต์ / Draft Assistant · แบน · พิค · Global BP | Draft / Draft Assistant · Ban · Pick · Global BP |
| เลน (code ใน DB) | Slayer · Jungle · Mid · Abyssal · Roaming | (เหมือนกัน) |
| ตำแหน่ง | แอแซสซิน · ไฟท์เตอร์ · เมจ · แครี่ · ซัพพอร์ต · แทงค์ | Assassin · Fighter · Mage · Carry · Support · Tank (`ROLE_EN` ใน `src/i18n/terms.ts`) |
| เครื่องมือ | แก้ทาง / Counter Pick · Combo · Matchup · Tier List · Item Build · คลังข้อมูลเกม · Patch Notes | Counter Pick · Combo · Matchup · Tier List · Item Build · Game Data · Patch Notes |
| สถิติ | Win Rate · Pick Rate · Ban Rate (คงเป็นภาษาอังกฤษ) | Win Rate · Pick Rate · Ban Rate |
| แรงก์ | ทุกแรงก์ · Commander ขึ้นไป · Pro (ใน dropdown: ทั้งหมด · Commander+ · Pro) | All ranks · Commander+ · Pro |
| ช่วงเกม | ต้นเกม · กลางเกม · ท้ายเกม | Early game · Mid game · Late game |
| AI | **Coach AI** (ตัดสินใจ 2026-11-27 ห้ามใช้ “Coach Ai”) | Coach AI |
| ชุมชน | ผู้สนับสนุน · ยืนยันแล้ว | Supporter · Verified |

- label ตำแหน่ง/เลนดึงจาก DB (`useFilterLabels`) ค่าใน `ROLE_OPTIONS` / `LANE_OPTIONS` เป็น fallback และ **code ของเลนห้ามเปลี่ยน** (ผูกกับ CHECK ใน DB)
- ปุ่มใช้คำกริยา: “บันทึก”, “ลองอีกครั้ง”, “ดูทั้งหมด”, “สร้าง Combo” · aria-label ไทย: “ย้อนกลับ”, “เปิดเมนู”, “ล้างคำค้นหา” (ผ่าน `t()` เหมือนข้อความอื่น)
- แยกประเภทข้อมูลให้ชัดด้วย label เสมอ: สถิติจริง / แนะนำโดยทีม (curated) / heuristic / AI / Community
- ข้อความ disclaimer มาตรฐานอยู่ใน `Footer.tsx` และ `lib/share-image/theme.ts` (`DISCLAIMER_TH`, `CREDIT_TH`)

### 8.1 ความยาวข้อความ

- คำอธิบายใต้ h1 **1 ประโยคสั้น** บอกว่าหน้านี้ช่วยทำอะไร ไม่ต้องอธิบายวิธีใช้ทั้งหมด
- caption ใต้หัวข้อใส่เฉพาะเมื่อบอกสิ่งที่หัวข้อไม่ได้บอก ถ้าแค่พูดซ้ำหัวข้อให้ตัดออก
- พูดแบบผู้เล่นพูดกันจริง: ฮีโร่ที่ “เก่ง” ในแพตช์ (ไม่ใช่ “ตัวแข็ง”) · คำที่เป็นคำปกติอยู่แล้ว เช่น “จุดแข็ง”, “ความแข็งแกร่ง” ใช้ได้
- ข้อความช่วยเหลือหรือคำเตือน 1 บรรทัด ใช้รูปแบบ “สิ่งที่เกิด · สิ่งที่ทำได้” และใช้ `·` แทนประโยคยาว
- ข้อจำกัดหรือวิธีคำนวณที่ยาว รวมไว้ใน `<details>` กล่องเดียวท้าย section หรือท้ายหน้า (ปิดไว้ก่อน) แต่ป้ายแหล่งข้อมูล / Heuristic / AI และข้อความเรื่องความเป็นส่วนตัวต้องเห็นได้โดยไม่ต้องกดเปิด
- การตั้งค่าที่ไม่ค่อยเปลี่ยน ใส่ใน `<details>` ที่ summary แสดงค่าปัจจุบัน (เช่น “ตั้งค่าการแนะนำ” ใน Draft Assistant) ห้ามซ่อน element ที่ทัวร์ (`data-tour`) ชี้ไป
- การ์ดสรุปหรือข้อสังเกต: หัวข้อ + ตัวเลขหลัก 1 บรรทัด + คำแนะนำสั้น ๆ ประโยคเต็มเปิดดูเมื่อแตะ (แบบ `InsightCard` ในหน้าวิเคราะห์เกม)

---

## 9. Accessibility และ responsive

- ทดสอบอย่างน้อยที่ **375px** (iPhone), 768px, 1024px+ ห้ามมี horizontal scroll ระดับหน้า (ใช้ `min-w-0`, `truncate`, `overflow-x-auto` เฉพาะแถวชิปหรือตาราง)
- Touch target ≥ 44px (`min-h-11`, `h-11 w-11`) · ชิป ≥ 36px (`min-h-9`)
- Focus: ใช้ outline ทองอัตโนมัติจาก `index.css` หรือ `focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg` ห้ามลบ focus โดยไม่มีตัวแทน
- Semantic: `<header>`, `<section aria-label="…">`, `<nav aria-label>`, หัวข้อเรียง h1 → h2 → h3, 1 `h1` ต่อหน้า
- Toggle/filter ที่สลับ view แบบง่ายใช้ `role="group"` + ปุ่ม `aria-pressed`; **ห้าม** ใส่ `role="tablist"` ครอบ `FilterChip` เพราะ FilterChip เป็นปุ่ม toggle ไม่ใช่ tab
- ถ้าเป็น Tabs จริง ต้องครบตาม WAI-ARIA: `role="tablist"` → children `role="tab"` + `aria-selected` + roving `tabIndex`, รองรับ ArrowLeft/ArrowRight และ Home/End, เชื่อม `aria-controls` กับ `role="tabpanel"` และ `aria-labelledby` กลับไปยัง tab; ใช้ Radix Tabs ได้
- สถานะเลือกต้องมี `aria-pressed` / `aria-selected` / `aria-current` และ **ห้ามใช้สีอย่างเดียว** บอกสถานะ (มีข้อความ ไอคอน หรือ border ประกอบ)
- ข้อความแจ้งสำหรับ screen reader ใช้ `<span className="sr-only">`
- ปุ่มห้ามซ้อนใน `<a>` (ดูแบบ HeroCard: FavoriteButton เป็นพี่น้องของ Link)
- ทุกช่องกรอกต้องมี accessible name: `<label htmlFor="field-id">` ต้องตรงกับ `id="field-id"` ของ control หรือใช้ `<label>` ครอบ control; ห้าม render label เป็น sibling ที่ไม่เชื่อมกัน
- ช่องกรอกบนมือถือ font ≥ 16px (กัน iOS ซูม)

---

## 10. Checklist เมื่อเพิ่มหน้าใหม่ (route)

1. สร้าง `src/pages/MyPage.tsx` เป็น **named export** ตาม Page template
2. `src/App.tsx`: `const MyPage = lazyNamed(() => import("@/pages/MyPage"), "MyPage", "<pack>");` (pack คำแปลอังกฤษของหน้า ดูหัวข้อ 8.0) แล้วเพิ่ม `<Route path="my-page" element={<MyPage />} />`
   - หน้าลูก/นอกเมนู → ห่อ `<WithNav crumbs={[HOME, …]} fallback="/parent">`
   - ต้องล็อกอิน → ห่อ `<RequireAuth>`
   - ⚠️ path ระดับบนสุดใหม่อาจชนกับ handle ผู้ใช้ (`/:handle`) ให้ตรวจก่อนว่าไม่มีโปรไฟล์ใช้ชื่อนั้น
3. `src/components/RouteMeta.tsx` เพิ่มใน `PAGES`: title รูปแบบ `RoV … — … | RoV LAB` + description ไทย (หน้า dynamic ตั้ง meta เองด้วย `applyDocumentMeta`)
4. SEO: หน้าสาธารณะ → `public/sitemap.xml` · หน้าส่วนตัว → `Disallow` ใน `public/robots.txt` (เทสต์ `tests/security/seoRoutes.test.ts`)
5. ถ้าเป็นเมนู → แก้ `src/components/layout/nav.tsx` ที่เดียว
6. ถ้าต้องการ preview ลิงก์แชร์จาก server → `vercel.json` rewrites + `api/share-meta`
7. อัปเดต route inventory ที่ `docs/Design.md` §1 (แหล่งจริงเพียงที่เดียว); `docs/ARCHITECTURE.md` ต้องชี้กลับมาที่ §1 ไม่สร้าง route list ซ้ำ

## 11. Checklist ก่อนส่งงาน (ทุกการแก้ UI)

- [ ] ใช้ token, primitive และ HeroIcon (ไม่มี hex หรือสีดิบใหม่, ไม่มี `<img>` ฮีโร่เอง)
- [ ] มีครบ loading / error / empty / success · error ≠ empty
- [ ] 375px ไม่ล้น, touch target 44px, focus มองเห็น, aria-label ครบ
- [ ] สลับแรงก์แล้ว state สำคัญไม่หาย และสถิติมี caption แหล่ง/แพตช์/แรงก์
- [ ] ไม่มี request เพิ่มที่ไม่จำเป็น (เช็ก Network tab), select เฉพาะคอลัมน์, ใช้ cache
- [ ] ข้อความไทยตามหัวข้อ 8, ชื่อฮีโร่และไอเทมเป็นภาษาอังกฤษ · ข้อความใหม่ผ่าน `t()` และมีคำแปลใน pack (`tests/i18n/coverage.test.ts` ผ่าน) · ดูหน้าเป็นภาษาอังกฤษที่ 375px แล้วไม่ล้น
- [ ] `npm run typecheck` · `npm test` · `npx vite build` ผ่าน (repo ไม่มี ESLint, `npm run lint` ใน CONTRIBUTING ใช้ไม่ได้)
- [ ] ไม่ deploy, merge, หรือรัน migration กับ production โดยไม่ได้รับอนุญาต · release branch ตั้งชื่อ `MAJOR.MINOR.PATCH` และอัปเดต `CHANGELOG.md` กับโน้ตผู้เล่นใน `src/features/whatsNew/releases.ts` (`docs/VERSIONING.md`)
- [ ] ถ้าเปลี่ยน token, component หรือ pattern → อัปเดต Design.md นี้

---

## 12. ความไม่สม่ำเสมอ (อย่าลอกตาม)

### แก้แล้วใน V1.1.6

| เรื่อง | สิ่งที่ทำ |
|---|---|
| ชื่อ Coach | ใช้ “Coach AI” ทั้งโค้ดและเอกสาร |
| สีดิบ | `amber/yellow` → `warn`, `red/rose` → `loss`, `emerald` → `win`, `sky` → `rift`, checkbox `accent-[...]` → `accent-accent`, hex ความยาก/Tier → `tier-*` (ข้อยกเว้นที่ตั้งใจ: วงแหวน cyan ของ Coach AI FAB, ปุ่ม Google) |
| h1 / wrapper | ปรับตามตระกูลใน §3.3 และ wrapper `max-w-5xl` ของ Counter Pick, Favorites, My Guides · Settings เลิกใช้ `<main>` ซ้อนใน shell |
| Confirm | `window.confirm` ทั้งหมดเปลี่ยนเป็น `confirmDialog()` · `ConfirmHost` mount ใน AppShell ครั้งเดียว (เดิมหน้า Hero Detail ไม่มี host ทำให้ลบ/บล็อกคอมเมนต์ขึ้นกล่อง native) |
| เมนู | รวม `NAV_GROUPS` ที่ซ้ำ 2 ไฟล์เป็น `nav.tsx` |
| ไอคอน | ฮีโร่/ไอเทมใน Draft slot, Hero combobox, Match analytics, Match card, Item usage, Item picker ใช้ `HeroIcon` (แคชรูปเดียวกัน) |
| ช่องกรอก | ช่อง/ dropdown ที่ตัวอักษร 14px (iOS ซูม) ใน dialog Tier List/Draft, รายงานคอมเมนต์, Contact links, Verified Rank, Tier editor, Community Draft เปลี่ยนเป็น `Input` / `Textarea` / `Select` / `SearchField` |
| ชิป | คลาสชิปที่เขียนเองใน Game Data, Match analytics, Admin editor, Build slots ใช้ `filterChipClass` |
| timeAgo | เหลือฟังก์ชันเดียวใน `lib/timeAgo.ts` |
| สี share image / PiP | `COLORS.faint` ตรง token · PiP ถอด palette light ที่ไม่ได้ใช้และใช้ `COLORS` / `TIER_COLORS` กลาง |
| โค้ดที่ไม่ได้ใช้ | ลบ `components/` ที่ root, `ComingSoon`, `AskCoach`, `VerifiedRankBadge`, `RoleChips`, `RankFilterRow`, `BuildItemRow`, `tierReason`, `services/insights` + mock |
| ลิงก์ผิด | รายงาน Community แบบ Combo ชี้ไป `/combos` (ไม่มี route) แก้เป็น `/combo?tab=community` |

### ยังเหลือ (ทำเป็นงานแยก)

| เรื่อง | สภาพปัจจุบัน | มาตรฐาน |
|---|---|---|
| Dialog | 2 ระบบ: Radix Dialog และ `features/community/Modal` (z-[90]) | งานใหม่ใช้ Radix Dialog ยกเว้นต่อยอด flow Draft/Tier List เดิม |
| Field class ต่อไฟล์ | หลายไฟล์มี `FIELD` / `INPUT_CLASS` / `ctl` ของตัวเอง (ส่วนใหญ่ 16px แล้ว) และฟอร์มแอดมินยังเป็น native input | ค่อยย้ายไป `Input` / `Textarea` / `Select` เมื่อแก้ไฟล์นั้น |
| ตาราง OCR review | `ScanReview` ใช้ช่อง 14px ในตาราง (อาจซูมบน iOS) | ทดสอบบน iPhone ก่อนเปลี่ยนขนาด เพราะกระทบความกว้างตาราง |
| ฟีเจอร์ที่ไม่ได้ต่อเข้า UI | `MaintenanceGate` ถูกถอดออก (PR #437) แต่แท็บแอดมิน “บำรุงรักษา” ยังตั้งเวลาได้ · `PublishDataCard` (R2 snapshot) ไม่มีหน้าไหนใช้ | ตัดสินใจว่าจะต่อกลับหรือเอาแท็บ/การ์ดออก |
| Theme | Project Instructions (Core Rule 4) พูดถึง light theme | มีทั้งมืดและสว่างตั้งแต่ 1.5.0 (§3.2) |
| Reserved handle | `RESERVED_USERNAMES` และ `is_reserved_handle()` ไม่รวมชื่อ route (`heroes`, `draft`, `build` …) | ระวังตอนเพิ่ม route ระดับบน (§10 ข้อ 2) ถ้าจะแก้ต้องมี migration |
| Form label | Login ใช้ placeholder แทน label | ใช้ label แบบ Contact (§6.7) |

---

## 12.1 Interaction patterns — Find Your Friend (1.8.0)

หน้า `/find-friend` เป็น flow จับคู่ผู้เล่นแบบ mutual-match ไม่ใช่แชตหรือระบบ presence; อย่าเรียกว่า opt-in จนกว่าจะเปลี่ยน default discoverability:
- Migration ปัจจุบันตั้งค่า Discoverability เป็นเปิด (`true`) สำหรับโปรไฟล์ Active ที่มี display name และ backfill ผู้ใช้เดิมที่เข้าเงื่อนไข; ผู้ใช้ปิดได้จาก Preferences. เพราะ toggle อยู่ลึกในแท็บ Preferences และไม่มี first-visit notice ว่าผู้ใช้ถูกเปิดให้ค้นพบแล้ว ต้องเพิ่ม disclosure ที่เห็นชัดใน onboarding/หน้าโปรไฟล์ พร้อมทางลัดปิดได้ทันที หรือเปลี่ยนเป็น opt-in default false หากไม่ต้องการเปิดเผยโดยปริยาย
- แยก 3 มุมมอง Discover / Matches / Preferences และแสดงเฉพาะเนื้อหาของแท็บที่เลือก
- การ์ดผู้เล่นใช้ภาพปก + avatar + ข้อมูลแรงก์/เลน/สไตล์/เวลาเล่น; action Like, Pass และเมนูรายงาน/บล็อกต้องอยู่ในตำแหน่งที่คาดเดาได้และมี touch target อย่างน้อย 44px
- Swipe เป็นทางเลือกเสริม; ปุ่ม Like/Pass ต้องใช้งานได้ครบสำหรับ keyboard, screen reader และผู้ใช้ที่ไม่สะดวก gesture
- คะแนน Compatibility ต้องอธิบายองค์ประกอบการคำนวณและระบุชัดว่าไม่ใช่คะแนนฝีมือ
- เปิดเผย game name และ contact links หลัง mutual match เท่านั้น; ห้ามนำข้อมูลเหล่านี้ไปใส่ใน public profile/candidate RPC
- ไม่เพิ่ม Realtime, GPS, chat หรือ polling ถ้าไม่มี requirement ใหม่ที่ชัดเจน; ใช้ RPC ที่จำกัดข้อมูลและ pagination
- ทุก mutation ต้องมี pending/disabled state, success/error feedback และป้องกัน double-submit; การยกเลิก Match/Block ต้องมี confirmation ที่ชัดเจน
- ทดสอบ cover/avatar fallback, รูปโหลดช้า, ไม่มีผู้เล่น, หมด candidate, network error, match ใหม่ และ account ที่ปิด discoverability

## 12.2 Current audit notes (2026-12-20)

- เอกสาร Design.md ต้องตรงกับ route, feature และ component จริงใน main; ห้ามถือรายการ route หรือภาพรวม feature เก่าเป็นแหล่งจริงโดยไม่ตรวจ App.tsx
- รายงานความสอดคล้องและประเด็นที่ยังต้องตรวจต่ออยู่ใน `docs/repo-audit-2026-12-20.md`; อัปเดตสถานะหลังทดสอบจริงเท่านั้น
- CI ปัจจุบันบังคับ `npm run typecheck`, `npm test` และ `npx vite build`; อย่าใช้ข้อความใน audit เก่าที่บอกว่า typecheck เป็น continue-on-error

## 12.3 Interaction and storage — Macro Planner

- แผนที่/Scenario ที่กำลังแก้ไข auto-save ลง **IndexedDB บนอุปกรณ์นี้** (ไม่ใช่ Supabase และไม่ใช่ LocalStorage); จำกัด 50 scenarios ต่อ browser profile. การลากฮีโร่/แก้เส้นทางจึงไม่ยิง network request ทุกครั้ง — เป็นแนวทางที่ควรรักษาไว้
- IndexedDB เป็น local workspace เท่านั้น: **ไม่ sync ข้ามอุปกรณ์อัตโนมัติ**. ถ้าต้องการข้ามเครื่อง ให้ใช้ action **บันทึกบน Cloud** ซึ่งบันทึก private macro ลง Supabase `my_macros` ภายใต้ owner RLS; version check ต้องป้องกันการเขียนทับ cloud version ที่ใหม่กว่า
- **แชร์ Community** เป็นอีก action และอีก visibility boundary: publish snapshot ลง community macro feed ไม่ใช่ผลข้างเคียงของการบันทึก local หรือ Cloud Save. ปุ่ม Save, Cloud Save และ Publish ต้องสื่อความต่างให้ชัดเจน
- ถ้า IndexedDB ใช้ไม่ได้ ให้ fallback เป็น memory พร้อมแจ้งผู้ใช้ว่า reload แล้วข้อมูลอาจหาย; ห้ามแสดงสถานะว่า auto-save สำเร็จถ้าบันทึกได้แค่ memory
- Scenario JSON ที่นำเข้า/เปิดจาก share ต้องผ่าน `sanitizeScenario` และ schema/size bounds ก่อนนำไป render หรือบันทึก; อย่าเชื่อ JSON จาก URL/Community โดยตรง
- Interaction: ไม่เลือก drawing tool ไว้ล่วงหน้า; ลากฮีโร่ลงแผนที่ได้ทันที, มี role/lane filters, mobile แสดงฮีโร่ 5 ตัวต่อแถว, map auto-fit, zone เส้นประปรับขนาดได้, undo/redo. ปุ่มและ gesture ต้องมี keyboard/touch alternative และไม่แย่ง vertical scroll บนมือถือ

## 12.4 Discord Bot and account-link architecture

- Discord Bot is an isolated Cloudflare Worker using a separate D1 database; it is not a Supabase table/RPC feature. The Discord interaction endpoint verifies Discord Ed25519 signatures and timestamp freshness before processing commands.
- Account linking flow: Discord `/link` creates a cryptographically random one-time code; only its SHA-256 hash is stored in D1 with a 10-minute expiry. The website reads the code from the URL fragment and sends it with the current Supabase access token to same-origin `/api/discord/link/complete`; the Vercel route validates origin/body size and proxies to the Worker. The Worker validates the Supabase token, reads only the caller's profile, enforces one-to-one Discord/RoV account mapping, consumes the code once, and syncs display name/rank/lane into D1 `player_profiles`.
- D1 is authoritative for Discord-side LFG posts, teams, membership and bot audit logs. Do not expose D1 credentials or query the D1 database from the browser. All Discord commands/components must derive the actor from the signed Discord interaction, never from user-supplied IDs.
- LFG invariants must be enforced atomically in D1, not only with preflight SELECTs: one open post per creator, one active team per Discord user, team capacity, and creator-only close/cancel. Closing/expiring a team must also transition its joined member rows to left. Filled posts must remain closable and expire after their deadline. Expiry must run on a schedule even when nobody invokes a command; do not rely only on lazy `expireStale()` calls during interactions.
- The deployed `rovlab-discord-bot` Worker and D1 schema currently live in Cloudflare but are not tracked in this repository. Before changing/redeploying the bot, export its four source files, D1 schema/migrations and Wrangler bindings into a versioned repo (or dedicated repo) so it can be reviewed, tested and recovered. Keep secret values in Cloudflare secrets only.
- Public Worker endpoints must enforce a streaming request-body cap before reading the full body; Discord interaction payloads are small, so reject oversized requests before signature verification.

## 13. เอกสารที่เกี่ยวข้อง

`README.md` (ฟีเจอร์) · `docs/ARCHITECTURE.md` · `docs/CONTRIBUTING.md` · `docs/DATABASE.md` · `docs/ux-ui-audit-2026-11.md` (ที่มาของกติกา control) · `docs/V1.1.2-theme-fallback.md` · `docs/r2-uploads.md` · `docs/DATA_POLICY.md` / `docs/DATA_SOURCES.md` · `docs/VERSIONING.md` · `docs/MOBILE_APP_PLAN.md` (แผนแอปมือถือ) · `skills/rov-brand-voice/SKILL.md` (น้ำเสียงแบรนด์)
