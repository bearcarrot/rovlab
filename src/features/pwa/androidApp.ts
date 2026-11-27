// ตรวจว่าเปิดจากแอป Android บน Google Play (Trusted Web Activity) หรือไม่ — docs/MOBILE_APP_PLAN.md เฟส 2
// สัญญาณ: แอปเปิด "/?source=twa" (start URL และ shortcuts ใน android/twa-manifest.json)
//         หรือ Chrome ส่ง referrer "android-app://app.rovlab" ตอนเปิดจากแอป (เช่น กดลิงก์ rovlab.app แล้วเด้งเข้าแอป)
// จำไว้ใน sessionStorage ของแท็บนั้นเท่านั้น: TWA ใช้ cookie/localStorage ร่วมกับ Chrome ปกติ
// ถ้าเก็บใน localStorage เว็บใน Chrome จะถูกนับเป็นแอปไปด้วย
// ใช้ซ่อนสิ่งที่ไม่ควรอยู่ในแอปบน Play (ลิงก์บริจาค Ko-fi) — เว็บและ PWA แสดงตามปกติ

export const ANDROID_APP_PACKAGE = "app.rovlab";
const SOURCE_PARAM = "source";
const SOURCE_VALUE = "twa";
const STORAGE_KEY = "rovlab:android-app";

export function detectAndroidApp(search: string, referrer: string, stored: string | null): boolean {
  if (stored === "1") return true;
  if (new URLSearchParams(search).get(SOURCE_PARAM) === SOURCE_VALUE) return true;
  const ref = `android-app://${ANDROID_APP_PACKAGE}`;
  return referrer === ref || referrer.startsWith(`${ref}/`);
}

/** URL เดิมโดยตัด `source=twa` ออก (ไม่ให้ติดไปกับลิงก์ที่ผู้ใช้แชร์) — คืน null ถ้าไม่มีอะไรต้องแก้ */
export function stripSourceParam(pathname: string, search: string, hash: string): string | null {
  const params = new URLSearchParams(search);
  if (params.get(SOURCE_PARAM) !== SOURCE_VALUE) return null;
  params.delete(SOURCE_PARAM);
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ""}${hash}`;
}

let androidApp = false;

/** เรียกครั้งเดียวใน main.tsx ก่อน render (ก่อน BrowserRouter อ่าน URL) */
export function initAndroidApp(): void {
  if (typeof window === "undefined") return;
  let stored: string | null = null;
  try {
    stored = window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    // บางโหมดของเบราว์เซอร์อ่าน storage ไม่ได้ — ใช้สัญญาณจาก URL/referrer อย่างเดียว
  }
  const { pathname, search, hash } = window.location;
  androidApp = detectAndroidApp(search, document.referrer, stored);
  if (!androidApp) return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // ไม่เป็นไร: หน้านี้ยังรู้ว่าเป็นแอปจากตัวแปรในหน่วยความจำ
  }
  const clean = stripSourceParam(pathname, search, hash);
  if (clean !== null) window.history.replaceState(window.history.state, "", clean);
}

/** true เมื่อเปิดจากแอป Android บน Google Play */
export function isAndroidApp(): boolean {
  return androidApp;
}
