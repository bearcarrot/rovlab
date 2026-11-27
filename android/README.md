# RoV LAB — แอป Android (Google Play)

แอป Android ของ RoV LAB เป็น **Trusted Web Activity (TWA)** คือแอปที่เปิด https://rovlab.app เต็มจอผ่าน Chrome
ไม่มีโค้ดแอปแยก เว็บอัปเดตเมื่อไร แอปก็อัปเดตตาม ต้องส่งแอปเวอร์ชันใหม่เฉพาะตอนเปลี่ยนชื่อ ไอคอน สิทธิ์ หรือเมื่อ Google Play บังคับอัปเดต target SDK (ปีละครั้ง)

- ตั้งค่าแอป: [`twa-manifest.json`](./twa-manifest.json) (ใช้กับ [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap))
- สร้างไฟล์แอป: GitHub Actions [`.github/workflows/android.yml`](../.github/workflows/android.yml) ไม่ต้องใช้คอมพิวเตอร์
- แผนรวม: [`docs/MOBILE_APP_PLAN.md`](../docs/MOBILE_APP_PLAN.md)

| ค่า | ใช้อะไร |
|---|---|
| Package name | `app.rovlab` (**เปลี่ยนไม่ได้หลังอัปโหลดครั้งแรก**) |
| Start URL | `/?source=twa` — เว็บใช้ตรวจว่าเปิดจากแอป (`src/features/pwa/androidApp.ts`) แล้วลบออกจาก URL ทันที |
| ในแอปต่างจากเว็บ | ซ่อนกล่องบริจาค Ko-fi (นโยบาย Payments ของ Google Play) · ซ่อนปุ่ม “ติดตั้ง RoV LAB” · ผู้สนับสนุนและปุ่มลงโฆษณายังแสดง (เป็นโฆษณา ไม่ใช่การรับเงินในแอป) |
| แจ้งเตือน | เปิดไว้ (`enableNotifications`) สำหรับ Web Push ในเฟส 3 |
| รองรับ | Android 7.0 ขึ้นไป (`minSdkVersion` 24 ตามที่ android-browser-helper ต้องการ) |
| versionName / versionCode | ตั้งอัตโนมัติตอน build: เวอร์ชันจาก `package.json` / เลขนาทีนับจาก epoch (เพิ่มขึ้นทุกครั้ง) |

## ขั้นตอนครั้งแรก

### 1. สมัคร Google Play Console (บัญชีส่วนตัว)
1. https://play.google.com/console/signup → เลือก **ส่วนตัว (Personal)** จ่าย $25 ครั้งเดียว และยืนยันตัวตนด้วยบัตรประชาชน/พาสปอร์ต (อาจใช้หลายวัน)
2. **ต้องยืนยันว่ามีมือถือ Android จริง**: ติดตั้งแอป Play Console บนเครื่อง Android 10 ขึ้นไป (ยืมเครื่องคนอื่นได้ เครื่องเดียวยืนยันได้หลายบัญชี) แล้วทำตามงาน “Verify that you have access to an Android mobile device”
3. สร้างแอป: ชื่อ `RoV LAB` · ภาษาเริ่มต้นไทย · แอป · ฟรี

### 2. สร้างกุญแจอัปโหลด (ครั้งเดียว)
ปุ่ม **Run workflow** จะขึ้นหลังไฟล์ workflow อยู่บน `main` แล้ว (merge PR ก่อน) · ทำจากมือถือได้ ถ้าแอป GitHub ไม่มีปุ่มให้เปิด github.com ใน Safari/Chrome
1. GitHub → repo → **Actions** → **Android app** → **Run workflow** → `mode = create-key` → Run
2. รอเสร็จ (ประมาณ 1 นาที) เปิด run นั้น → ดาวน์โหลด artifact `rovlab-upload-key-DELETE-AFTER-SAVING`
3. **Settings → Secrets and variables → Actions → New repository secret** สร้าง 2 ตัว:
   - `ANDROID_KEYSTORE_BASE64` = ข้อความทั้งหมดในไฟล์ `ANDROID_KEYSTORE_BASE64.txt`
   - `ANDROID_KEYSTORE_PASSWORD` = ข้อความในไฟล์ `ANDROID_KEYSTORE_PASSWORD.txt`
   - บน iPhone: เปิด zip ในแอป Files → เปิดไฟล์ .txt → กดค้างที่ข้อความ → Select All → Copy (ต้องได้ครบทั้งก้อน ถ้าไม่ครบ ขั้นตอน build จะแจ้งว่าเปิดกุญแจไม่ได้)
4. เก็บ zip ไว้ที่ปลอดภัย (เช่น Google Drive ส่วนตัว) แล้ว **ลบ artifact** ในหน้า run (หมดอายุเองใน 1 วัน)

ถ้ากุญแจอัปโหลดหาย: Google Play App Signing ถือกุญแจจริงของแอปอยู่ ขอรีเซ็ตกุญแจอัปโหลดได้ใน Play Console (Setup → App signing) แล้วรัน `create-key` ใหม่

### 3. สร้างไฟล์แอป
1. **Actions → Android app → Run workflow** → `mode = build` (ค่าเริ่มต้น)
2. ประมาณ 5–10 นาที ดาวน์โหลด artifact `rovlab-android-<เวอร์ชัน>-<versionCode>` จะมี
   - `app-release-bundle.aab` → อัปโหลดใน Play Console
   - `app-release-signed.apk` → ลงเครื่อง Android ทดสอบตรง ๆ ได้ (ก่อนเชื่อมโดเมนจะเห็นแถบ URL ด้านบน เป็นปกติ)

### 4. ทดสอบแบบปิด (บังคับสำหรับบัญชีส่วนตัวใหม่)
1. Play Console → **Test and release → Testing → Closed testing** → สร้าง track → อัปโหลด `.aab`
2. ครั้งแรกจะถามเรื่อง **Play App Signing** → ใช้ค่าที่ Google แนะนำ (ให้ Google เก็บกุญแจเซ็นแอป)
3. ใส่อีเมล Google ของผู้ทดสอบ **อย่างน้อย 12 คน (แนะนำ 15–20 กันคนหลุด)** ส่งลิงก์ opt-in ให้ทุกคนกดเข้าร่วมแล้วติดตั้งจาก Play (การลง APK เองไม่นับ)
4. ผู้ทดสอบต้องอยู่ในโปรแกรม **ต่อเนื่อง 14 วัน** ระหว่างนี้ควรเก็บ feedback และส่งอัปเดตอย่างน้อย 1 ครั้ง (ใช้ตอบแบบสอบถามขอเปิด production)
5. ครบ 14 วัน → **Apply for production** → ตอบแบบสอบถาม → รอรีวิว

### 5. เชื่อมโดเมนกับแอป (ให้เปิดเต็มจอ ไม่มีแถบ URL)
1. Play Console → **Test and release → Setup → App signing** → คัดลอก **SHA-256 certificate fingerprint** ของ *App signing key* (และของ *Upload key*)
2. ส่งสองค่านี้ให้ผู้พัฒนา (หรือ AI agent) เพื่อสร้าง `public/.well-known/assetlinks.json` แล้ว deploy เว็บ
3. เช็กด้วย https://developers.google.com/digital-asset-links/tools/generator (domain `rovlab.app`, package `app.rovlab`)
   ถ้า fingerprint ไม่ตรง แอปยังเปิดได้แต่จะมีแถบ URL ด้านบน

### 6. Store listing และนโยบาย
- คำอธิบายภาษาไทย, ไอคอน 512×512 (ไฟล์ `store_icon.png` ถูกสร้างตอน build หรือใช้ `/v1/icon-512.png`), กราฟิกเด่น 1024×500, ภาพหน้าจอมือถืออย่างน้อย 2 รูป (สัดส่วนไม่เกิน 2:1)
- Privacy Policy: https://rovlab.app/privacy
- Data safety: ระบุเฉพาะข้อมูลที่เก็บจริง (บัญชีผ่าน Supabase Auth, เนื้อหาที่ผู้ใช้โพสต์, ภาพที่อัปโหลดเพื่อวิเคราะห์เกม) ไม่มี Vercel Analytics / Speed Insights
- Content rating: ทำแบบสอบถาม IARC (แอปเครื่องมือเกม มีเนื้อหาที่ผู้ใช้สร้างและคอมเมนต์)
- ระบุว่า RoV LAB เป็นเว็บของแฟน **ไม่ได้เป็นของ Garena หรือ Tencent** ในคำอธิบาย (เลี่ยงปัญหานโยบาย Impersonation / IP)

## เช็กลิสต์ทดสอบในแอป
- [ ] เปิดจากไอคอนแล้วไม่มีแถบ URL (หลังทำข้อ 5)
- [ ] เข้าสู่ระบบด้วย Google และอีเมลได้ แล้วกลับเข้าแอปถูกหน้า
- [ ] หน้าแรกไม่มีกล่อง Ko-fi และเมนูไม่มีปุ่ม “ติดตั้ง RoV LAB”
- [ ] กดค้างไอคอนเห็น shortcuts 4 อัน และเปิดถูกหน้า
- [ ] ปิดเน็ตแล้วเปิดหน้าใหม่ เห็นหน้า “ไม่มีการเชื่อมต่ออินเทอร์เน็ต”
- [ ] อัปโหลดภาพวิเคราะห์เกม / แชร์ลิงก์ / เปิดลิงก์ภายนอก (YouTube, Discord) ใช้งานได้

## แก้ค่าแอป
แก้ `twa-manifest.json` แล้วเปิด PR — workflow จะ build ทดสอบด้วยกุญแจชั่วคราวให้อัตโนมัติ หลัง merge ค่อยรัน `mode = build` เพื่อได้ไฟล์จริง
อัปเกรด Bubblewrap: เปลี่ยน `BUBBLEWRAP_VERSION` และ `ANDROID_BUILD_TOOLS` ใน workflow ให้ตรงกับเวอร์ชันนั้น
