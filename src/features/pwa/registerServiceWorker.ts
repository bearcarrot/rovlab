// ลงทะเบียน service worker (public/sw.js) — เฉพาะ production บน https และหลังหน้าโหลดเสร็จ เพื่อไม่แย่ง bandwidth ตอนเปิดแอป
// sw.js ทำแค่หน้า offline ตอนเปิดหน้าไม่ได้ (ไม่แคชไฟล์/ข้อมูล) ดู docs/MOBILE_APP_PLAN.md
// ปิดฉุกเฉิน: ตั้ง VITE_DISABLE_SW=1 แล้ว deploy ใหม่ → ทุกเครื่องที่เปิดเว็บจะ unregister service worker เดิม

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;

  if (import.meta.env.VITE_DISABLE_SW === "1") {
    void sw
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .catch(() => {});
    return;
  }

  if (!import.meta.env.PROD || window.location.protocol !== "https:") return;

  const register = () => {
    sw.register("/sw.js", { scope: "/" }).catch(() => {
      // ลงทะเบียนไม่ได้ (เช่น โหมดส่วนตัวบางเบราว์เซอร์) — เว็บยังใช้ได้ตามปกติ แค่ไม่มีหน้า offline
    });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
