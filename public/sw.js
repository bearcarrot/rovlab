// RoV LAB service worker — ตั้งใจให้เล็กที่สุด (docs/MOBILE_APP_PLAN.md เฟส 1)
//
// ทำอย่างเดียว: ตอน "เปิดหน้า" (navigation) ขอจาก network ก่อนเสมอ ถ้าออฟไลน์จึงแสดง /offline.html
// ไม่ยุ่งกับคำขออื่นเลย (JS/CSS/รูป/API/Supabase/R2 ใช้ HTTP cache เดิม) จึง:
//   - ไม่มีไฟล์ JS ค้างหลัง deploy (index.html ยังมาจาก network ทุกครั้ง)
//   - ไม่เพิ่มคำขอ Supabase / R2 / Vercel
// เป็นฐานสำหรับ Web Push ในเฟส 3
//
// ปิดฉุกเฉิน: ตั้ง env VITE_DISABLE_SW=1 แล้ว deploy ใหม่ แอปจะ unregister service worker เอง
// (src/features/pwa/registerServiceWorker.ts) — ถ้าแก้ไฟล์นี้ให้เปลี่ยน VERSION ด้วย

const VERSION = "v2";
const OFFLINE_CACHE = "rovlab-offline-" + VERSION;
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("rovlab-") && key !== OFFLINE_CACHE).map((key) => caches.delete(key)));
      // ยิงคำขอหน้าเว็บขนานกับการปลุก service worker (ไม่ให้การเปิดหน้าช้าลง)
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return; // คำขออื่นทั้งหมด: ให้เบราว์เซอร์จัดการตามปกติ
  event.respondWith(
    (async () => {
      try {
        const preloaded = await event.preloadResponse;
        if (preloaded) return preloaded;
        return await fetch(request);
      } catch (error) {
        const offline = await caches.match(OFFLINE_URL);
        return offline || Response.error();
      }
    })()
  );
});
