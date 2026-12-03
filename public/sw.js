// RoV LAB service worker — ตั้งใจให้เล็กที่สุด (docs/MOBILE_APP_PLAN.md เฟส 1)
//
// ทำอย่างเดียว: ตอน "เปิดหน้า" (navigation) ขอจาก network ก่อนเสมอ ถ้าออฟไลน์จึงแสดง /offline.html
// ไม่ยุ่งกับคำขออื่นเลย (JS/CSS/รูป/API/Supabase/R2 ใช้ HTTP cache เดิม) จึง:
//   - ไม่มีไฟล์ JS ค้างหลัง deploy (index.html ยังมาจาก network ทุกครั้ง)
//   - ไม่เพิ่มคำขอ Supabase / R2 / Vercel
// Web Push (เฟส 3, docs/WEB_PUSH.md): แสดงแจ้งเตือนจาก supabase/functions/push และเปิดหน้าที่เกี่ยวข้องเมื่อกด
//   เปิดได้เฉพาะ path ในเว็บเดียวกัน (กันลิงก์ออกนอกเว็บจาก payload)
//
// ปิดฉุกเฉิน: ตั้ง env VITE_DISABLE_SW=1 แล้ว deploy ใหม่ แอปจะ unregister service worker เอง
// (src/features/pwa/registerServiceWorker.ts) — ถ้าแก้ไฟล์นี้ให้เปลี่ยน VERSION ด้วย

const VERSION = "v4";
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

// ---------- Web Push ----------
const FALLBACK_URL = "/notifications";

// รับเฉพาะ path ในเว็บนี้ ("/x") ไม่รับ "//host", "/\\host" หรือ URL เต็ม
function safePath(value) {
  return typeof value === "string" && value.length <= 300 && /^\/(?![\/\\])[^\s\\]*$/.test(value) ? value : FALLBACK_URL;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 120) : "RoV LAB";
  const options = {
    body: typeof data.body === "string" ? data.body.slice(0, 240) : "",
    icon: "/v1/icon-192.png",
    tag: typeof data.tag === "string" && data.tag ? data.tag.slice(0, 80) : undefined,
    data: { url: safePath(data.url) },
  };
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // แท็บที่เปิดอยู่: ให้กระดิ่งนับใหม่ทันที (src/features/notifications/NotificationsContext.tsx)
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) client.postMessage({ type: "rovlab:push" });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(safePath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        try {
          const focused = await client.focus();
          await (focused || client).navigate(target);
          return;
        } catch (error) {
          // แท็บนี้พาไปหน้าอื่นไม่ได้ (ยังไม่อยู่ใต้ service worker) → เปิดหน้าต่างใหม่แทน
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});
