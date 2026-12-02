# RoV LAB — แผนทำ Mobile App

> สถานะ: เฟส 0 และเฟส 1 ทำแล้วใน **V1.2.0** (ยกเว้น screenshots และหน้าแชร์ลิงก์ติดตั้ง) · เฟส 2 เตรียมโค้ดและ workflow สร้างแอปแล้ว รอสมัคร Play Console (อัปเดต 2026-11-27) ตัวเลขค่าธรรมเนียมและกติกาของ store ตรวจจากแหล่งในหัวข้อ “แหล่งอ้างอิง” ณ วันที่เขียน ก่อนเริ่มแต่ละเฟสให้เช็กใหม่

## 1. โจทย์

ผู้ใช้อยาก “ดาวน์โหลดเป็นแอป” ได้ ซึ่งในทางปฏิบัติแปลว่า:

1. หาเจอใน **Google Play / App Store** แล้วกดติดตั้งได้
2. มี **ไอคอนบนหน้าจอโฮม** เปิดแล้วเต็มจอ ไม่มีแถบเบราว์เซอร์
3. (ต่อยอด) **แจ้งเตือน** เช่น แพตช์ใหม่ ประกาศ หรือมีคนตอบคอมเมนต์

ข้อจำกัดของโปรเจกต์: ทำคนเดียวกับ AI agent, คุมค่าใช้จ่าย (Vercel $20 + Supabase $25 ต่อเดือน), ทดสอบได้จาก iPhone เป็นหลัก, ต้องไม่ทำให้เว็บเดิมพัง

## 2. สิ่งที่มีอยู่แล้ว (จากโค้ดปัจจุบัน)

| ส่วน | สถานะ |
|---|---|
| `public/manifest.webmanifest` | มี `id`, `name`, `start_url`, `display: standalone`, `categories`, `launch_handler`, ไอคอน 192/512/maskable, `shortcuts` 4 อัน (V1.2.0) · **ยังไม่มี** `screenshots` |
| ปุ่ม “ติดตั้ง RoV LAB” (`features/pwa/InstallApp.tsx`) | Android ใช้ `beforeinstallprompt` · iOS แสดงวิธี “เพิ่มไปยังหน้าจอโฮม” · ตรวจ in-app browser ของ LINE / Facebook แล้วบอกให้เปิดใน Safari/Chrome |
| Service worker | `public/sw.js` (V1.2.0) ทำแค่หน้า offline (`public/offline.html`) ตอนเปิดหน้าไม่ได้ · ลงทะเบียนใน `features/pwa/registerServiceWorker.ts` · ยังไม่มี push |
| `/.well-known/` | มี `ai-catalog.json` (ไฟล์ static ใน `public/` เสิร์ฟก่อน rewrite ได้) |
| Safe area / standalone | AppShell, Header, BottomNav รองรับ `env(safe-area-inset-*)` แล้ว |

สรุป: เว็บติดตั้งเป็น PWA ได้ครบเงื่อนไขแล้ว มีหน้า offline แต่ยังไม่อยู่ใน store และยังแจ้งเตือนไม่ได้

## 3. ทางเลือก

| ทาง | ได้อะไร | ค่าใช้จ่าย | งาน/ความเสี่ยง |
|---|---|---|---|
| **A. PWA ให้สมบูรณ์** | ติดตั้งจากเว็บได้ดีขึ้น (Android มีหน้าติดตั้งพร้อมภาพตัวอย่าง), เปิดเร็วขึ้น, หน้า offline | 0 | ต่ำ · service worker ต้องออกแบบไม่ให้ค้างไฟล์ JS เก่าหลัง deploy |
| **B. Android: Trusted Web Activity (TWA) บน Google Play** | อยู่ใน Play Store จริง, เปิดเต็มจอด้วย Chrome, อัปเดตตามเว็บอัตโนมัติไม่ต้องส่งแอปใหม่ | $25 ครั้งเดียว | ต่ำ–กลาง · ต้องมี `assetlinks.json`, บัญชี personal ใหม่ต้องทำ closed test 12 คน 14 วัน |
| **C. iOS: Capacitor บน App Store** | อยู่ใน App Store | $99 ต่อปี + เครื่องสร้าง iOS (Mac หรือ cloud build) | **สูง** · แอปที่เป็นแค่เว็บห่อมักโดนปฏิเสธตาม Guideline 4.2 ต้องมีฟีเจอร์ native ที่เว็บทำไม่ได้ |
| D. เขียนแอป native ใหม่ (React Native / Expo) | ประสบการณ์ native เต็มที่ | สูงมาก (ดูแลสองโค้ดเบส) | ไม่แนะนำตอนนี้ |

## 4. แนะนำ: ทำเป็นเฟส

### เฟส 0 — เตรียม PWA (1–2 วัน, ไม่มีค่าใช้จ่าย)
- ✅ V1.2.0: manifest มี `id: "/"`, `categories: ["games", "utilities"]`, `launch_handler`, `shortcuts` (Tier List, Draft Assistant, Counter Pick, ฮีโร่ทั้งหมด — เลือกเฉพาะหน้าที่ไม่ต้องล็อกอิน)
- ⏳ `screenshots`: ต้องใช้ภาพจริงจากมือถือ (สัดส่วนไม่เกิน 2:1 ตามเกณฑ์ Play เช่น 1080×1920; ภาพ iPhone 1179×2556 ต้อง crop) เก็บเป็นไฟล์ใหม่ใน `/v1/` หรือ `/v2/`
- ⏳ หน้า “ติดตั้งแอป” ที่แชร์ลิงก์ได้: ทำพร้อมเฟส 2 เพื่อใส่ปุ่ม Google Play ในหน้าเดียวกัน
- ⏳ นับจำนวนติดตั้งจาก event `appinstalled`: ยังไม่มีช่องทางวัดผลฝั่ง client ที่ไม่เพิ่ม request (ถอด Vercel Analytics แล้ว) ใช้ยอดติดตั้งจาก Play Console แทนเมื่อเฟส 2 เสร็จ

### เฟส 1 — Service worker ขั้นต่ำ (2–3 วัน)
✅ ทำแล้วใน V1.2.0 โดยลดขอบเขตจากร่างแรกให้เสี่ยงน้อยที่สุด:
- `public/sw.js` ดักเฉพาะ **การเปิดหน้า (navigation)**: ขอจาก network ก่อนเสมอ (ใช้ navigation preload ไม่ให้ช้าลง) ถ้าออฟไลน์จึงแสดง `public/offline.html` ที่แคชไว้ตอนติดตั้ง
- **ไม่ cache app shell, `/assets/*`, รูป, `/api/*`, Supabase หรือ R2** — `/assets/*` มี HTTP cache แบบ `immutable` อยู่แล้ว การแคชซ้ำใน service worker ได้ประโยชน์น้อยแต่เสี่ยงไฟล์ JS ค้างหลัง deploy · ไม่เพิ่ม request หรือ egress
- เพราะไม่ได้เสิร์ฟ JS จาก service worker จึงใช้ `skipWaiting` ได้ปลอดภัย ไม่ต้องมี toast “มีเวอร์ชันใหม่” (boot-reload ใน `index.html` ยังทำงานเหมือนเดิม)
- ลงทะเบียนเฉพาะ production บน https หลังหน้าโหลดเสร็จ · ปิดฉุกเฉิน: ตั้ง `VITE_DISABLE_SW=1` แล้ว deploy ใหม่ ทุกเครื่องจะ unregister เอง
- CSP: ไม่มี `worker-src` จึง fallback ไป `script-src 'self'` ซึ่งอนุญาต `/sw.js` อยู่แล้ว · `connect-src 'self'` ครอบคลุม fetch ของ service worker · `sw.js` และ `offline.html` ได้ `Cache-Control: no-store` จาก rule catch-all ใน `vercel.json`
- เทสต์: `tests/pwa/serviceWorker.test.ts` (รัน `sw.js` ใน sandbox: install/activate/offline/ไม่ดักคำขออื่น, หน้า offline ไม่มีสคริปต์, header ไม่ immutable, manifest)
- เป็นเงื่อนไขของเฟส 3 (push) ด้วย

### เฟส 2 — Android บน Google Play ด้วย TWA (1 สัปดาห์งาน + รอ 14 วันทดสอบ)
ตัดสินใจแล้ว (2026-11-27): บัญชี Play Console **ส่วนตัว** · สร้างแอปด้วย **GitHub Actions** (ไม่ต้องใช้คอมพิวเตอร์) · **ซ่อน Ko-fi เฉพาะในแอป**

✅ เตรียมแล้วใน V1.2.0 (คู่มือทีละขั้น: [`android/README.md`](../android/README.md)):
- `android/twa-manifest.json` — package `app.rovlab` (เปลี่ยนไม่ได้หลังอัปโหลดครั้งแรก), start URL `/?source=twa`, shortcuts เดียวกับเว็บ, เปิด notification delegation ไว้รอเฟส 3
- `.github/workflows/android.yml` — `create-key` สร้างกุญแจอัปโหลด (ครั้งเดียว) · `build` สร้าง `.aab` + `.apk` ด้วย Bubblewrap เวอร์ชันที่ pin ไว้ · PR ที่แก้ `android/**` build ทดสอบด้วยกุญแจชั่วคราว · รันเองเท่านั้น ไม่กินนาที Actions ทุก push
- `src/features/pwa/androidApp.ts` — ตรวจว่าเปิดจากแอป (start URL หรือ referrer `android-app://app.rovlab`) เก็บใน `sessionStorage` (TWA ใช้ localStorage ร่วมกับ Chrome) แล้วซ่อนกล่อง Ko-fi และปุ่มติดตั้ง · ผู้สนับสนุนและปุ่มลงโฆษณายังแสดง (เป็นโฆษณา ไม่ใช่การรับเงินในแอป)
- `vercel.json` ignoreCommand ข้ามการ build เว็บเมื่อแก้แค่ `android/`

⏳ ต้องทำโดยเจ้าของบัญชี:
1. สมัคร Play Console ($25) + ยืนยันตัวตน + **ยืนยันว่ามีมือถือ Android จริง** (Android 10+, ใช้แอป Play Console; ยืมเครื่องได้)
2. รัน `create-key` → ตั้ง secrets → รัน `build` → อัปโหลด `.aab` เข้า closed testing (เปิด Play App Signing)
3. ผู้ทดสอบ ≥ 12 คน (แนะนำ 15–20 จากกลุ่ม Facebook / Discord) opt-in และติดตั้งจาก Play ต่อเนื่อง 14 วัน แล้วขอเปิด production
4. ส่ง SHA-256 ของ App signing key + Upload key จาก Play Console เพื่อสร้าง `public/.well-known/assetlinks.json` (มีเทสต์ตรวจรูปแบบรออยู่แล้ว) — ถ้าไม่ตรง แอปจะมีแถบ URL
5. Store listing ไทย, ภาพหน้าจอ, Privacy Policy (`/privacy`), Data safety ตามข้อมูลที่เก็บจริง (Supabase Auth, เนื้อหาที่ผู้ใช้โพสต์, ภาพที่อัปโหลดเข้า OCR) — **ไม่มี Vercel Analytics / Speed Insights**
6. หลังขึ้น production: แอปอัปเดตตามเว็บเอง ส่งเวอร์ชันใหม่เฉพาะตอนเปลี่ยนไอคอน/ชื่อ/สิทธิ์ หรือเมื่อ Play บังคับ target SDK ใหม่

### เฟส 3 — แจ้งเตือน (Web Push) (1 สัปดาห์)
✅ ทำแล้ว (2026-12-02, branch 1.5.9): ตอบกลับ/กล่าวถึงคอมเมนต์ + ประกาศที่แอดมินเลือกส่ง · ตั้งค่า → การแจ้งเตือน · รายละเอียด การตั้งค่า และวิธีหยุดฉุกเฉิน: [`docs/WEB_PUSH.md`](WEB_PUSH.md) · ยังไม่ทำ: ไอคอนแจ้งเตือนสีเดียว (`monochromeIconUrl`) สำหรับแอป Android
- ใช้ได้ทั้ง Android (Chrome/TWA) และ iPhone ที่ **ติดตั้งลงหน้าจอโฮมแล้ว** (iOS/iPadOS 16.4 ขึ้นไป) ต้องขอสิทธิ์จากการกดปุ่มของผู้ใช้
- ต้องมี: service worker (เฟส 1), VAPID keys, ตารางเก็บ subscription (RLS: เจ้าของเท่านั้น), Edge Function ส่ง push
- เริ่มจากเหตุการณ์ที่มีค่าและนาน ๆ ครั้ง (คุมจำนวน invocation และ log) — **ตัดสินใจแล้ว: ประกาศจากแอดมิน และมีคนตอบคอมเมนต์** ก่อน
- แอป Android เปิด notification delegation ไว้แล้ว (Web Push จะขึ้นเป็นแจ้งเตือน Android) ควรเพิ่มไอคอนแจ้งเตือนแบบสีเดียว (`monochromeIconUrl`) ก่อนเปิดใช้

### เฟส 4 — iOS App Store (ทำเมื่อมีฟีเจอร์ native จริง)
- ใช้ **Capacitor** ห่อเว็บเดิม แต่ต้องมีเหตุผลที่เว็บทำไม่ได้ เพื่อไม่โดน Guideline 4.2 ตัวอย่างที่เข้ากับ RoV LAB:
  - **Share Extension:** แชร์ภาพหน้าสรุปผลจาก Photos เข้า “วิเคราะห์เกม” (OCR) ได้ทันที
  - Push ผ่าน APNs, Widget “Tier List วันนี้”, ปุ่มลัด Siri/Shortcuts
- ต้องมี Apple Developer Program ($99/ปี) และ Mac หรือบริการ build บนคลาวด์ (เพราะตอนนี้ทดสอบได้จาก iPhone อย่างเดียว)
- ระหว่างนี้ผู้ใช้ iPhone ใช้ PWA (เพิ่มไปยังหน้าจอโฮม) + Web Push จากเฟส 3 ได้แล้ว

## 5. ค่าใช้จ่ายและเวลาโดยประมาณ

| เฟส | เงิน | เวลา (โดยประมาณ) |
|---|---|---|
| 0 PWA | 0 | 1–2 วัน |
| 1 Service worker | 0 | 2–3 วัน |
| 2 Google Play (TWA) | $25 ครั้งเดียว | ~1 สัปดาห์ + closed test 14 วัน + รีวิว |
| 3 Web Push | Edge Function invocation เพิ่มเล็กน้อย | ~1 สัปดาห์ |
| 4 App Store | $99/ปี + Mac/cloud build | 2–4 สัปดาห์ และอาจต้องแก้ตามรีวิวหลายรอบ |

ผลต่อ infra: TWA และ PWA ใช้เว็บและข้อมูลชุดเดิม ไม่เพิ่มคำขอ Supabase ต่อการเปิดหน้า · service worker (V1.2.0) แคชแค่หน้า offline ไม่เพิ่ม R2/Supabase/Vercel · การสร้างแอปใช้นาที GitHub Actions ราว 5–10 นาทีต่อครั้ง เฉพาะตอนสั่ง

## 6. ความเสี่ยงที่ต้องระวัง

- **ไฟล์ JS ค้างหลัง deploy** ถ้า service worker cache `index.html` ผิดวิธี → V1.2.0 ไม่แคช JS/HTML เลย (network-first เฉพาะ navigation) และมี kill switch `VITE_DISABLE_SW=1`
- **การเข้าสู่ระบบในแอป Android** (Google / อีเมล / ลิงก์รีเซ็ตรหัสผ่าน) ต้องทดสอบจริงช่วง closed test เพราะบางขั้นเปิดนอกโดเมน rovlab.app
- **กุญแจอัปโหลดหาย** → ขอรีเซ็ตได้เพราะใช้ Play App Signing (Google ถือกุญแจจริงของแอป)
- **Digital Asset Links ไม่ตรงคีย์** → แอป Android เปิดเป็น Custom Tab
- **นโยบาย store**: ลิงก์บริจาค/สปอนเซอร์ (Google Play), แอปที่เป็นแค่เว็บ (Apple 4.2), ต้องบอกชัดว่าไม่ใช่แอปทางการของ Garena (มีใน Footer/Disclaimer แล้ว) และไม่ใช้โลโก้/ชื่อเกมเป็นไอคอนแอป
- **in-app browser ของ LINE/Facebook** ติดตั้ง PWA ไม่ได้ (มีข้อความแนะนำแล้ว) ลิงก์โปรโมตควรชี้ไปหน้า Play Store โดยตรงเมื่อเฟส 2 เสร็จ

## 7. คำถามที่ต้องตัดสินใจ

1. ~~Google Play แบบ personal หรือ organization~~ → **personal** (ยังไม่ได้สมัคร)
2. ~~ซ่อน Ko-fi/สปอนเซอร์ในแอป Android~~ → **ซ่อน Ko-fi เฉพาะในแอป** (ผู้สนับสนุน/ลงโฆษณายังแสดง)
3. ~~แจ้งเตือนเรื่องไหนก่อน~~ → **ประกาศจากแอดมิน + มีคนตอบคอมเมนต์**
4. ~~สร้างแอปจากคอมหรือคลาวด์~~ → **GitHub Actions**
5. iOS App Store: รอให้มีฟีเจอร์ native (เช่น Share Extension ส่งภาพ OCR) ก่อน หรือพอใจกับ PWA บน iPhone ไปก่อน?

## แหล่งอ้างอิง

- Google Play — App testing requirements for new personal developer accounts: https://support.google.com/googleplay/android-developer/answer/14151465
- Android Developers — Trusted Web Activities Quick Start (Bubblewrap, Digital Asset Links): https://developer.android.com/develop/ui/views/layout/webapps/guide-trusted-web-activities-version2
- Chrome for Developers — Android Concepts for Web Developers (assetlinks, signing keys): https://developer.chrome.com/docs/android/trusted-web-activity/android-for-web-devs
- Google Play — Verify access to a real Android device (บัญชีส่วนตัวใหม่): https://support.google.com/googleplay/android-developer/answer/14316361
- Bubblewrap CLI (build ใน CI ด้วย `BUBBLEWRAP_KEYSTORE_PASSWORD` / `BUBBLEWRAP_KEY_PASSWORD`): https://github.com/GoogleChromeLabs/bubblewrap/tree/main/packages/cli
- Apple — Choosing a Membership (Apple Developer Program 99 USD/ปี): https://developer.apple.com/support/compare-memberships
- Apple — App Store Review Guidelines 4.2 Minimum Functionality: https://developer.apple.com/app-store/review/guidelines/#minimum-functionality
- WebKit — Web Push for Web Apps on iOS and iPadOS (16.4): https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- Apple — Sending web push notifications in web apps and browsers: https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
