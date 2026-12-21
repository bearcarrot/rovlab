// ต้องเป็น import แรก: จำว่าเบราว์เซอร์นี้เคยใช้ RoV LAB มาก่อนไหม ก่อนที่ส่วนอื่นจะเขียน localStorage (ใช้ตัดสินใจเรื่องป๊อปอัป "มีอะไรใหม่")
import "@/features/whatsNew/firstVisit";
import React from "react";
import ReactDOM from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "@/features/auth/AuthContext";
import { NotificationsProvider } from "@/features/notifications/NotificationsContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ToastProvider } from "@/components/ui/toast";
import { initAndroidApp } from "@/features/pwa/androidApp";
import { registerServiceWorker } from "@/features/pwa/registerServiceWorker";
import { lang, loadPacks } from "@/i18n";
import "./index.css";

// เปิดจากแอป Android (Google Play) หรือไม่ — ต้องทำก่อน render เพราะตัด ?source=twa ออกจาก URL ก่อน BrowserRouter อ่าน
initAndroidApp();

// ภาษาของหน้านี้ (ไทย/อังกฤษ) ถูกเลือกครั้งเดียวตอนโหลด: โหมดอังกฤษโหลดคำแปลชุดหลัก (shell) ก่อน render ส่วนโหมดไทยไม่โหลดอะไรเพิ่ม
document.documentElement.lang = lang;

// ErrorBoundary ชั้นนอกสุด: กันจอดำเมื่อเกิด error นอก layout (เช่น ใน AuthProvider)
// ToastProvider อยู่เหนือ AuthProvider/App เพื่อให้ toast ไม่หายตอนหน้าถูก remount (AppShell ใช้ key={rank})
function render() {
  // A data router is required for React Router navigation blockers.
  const router = createBrowserRouter([{ path: "*", element: <App /> }]);
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <NotificationsProvider>
              <RouterProvider router={router} />
            </NotificationsProvider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
}

if (lang === "en") void loadPacks(["shell"]).then(render);
else render();

// หน้า offline สำหรับแอปที่ติดตั้ง (PWA / Android) — ลงทะเบียนหลังหน้าโหลดเสร็จ ไม่กระทบการเปิดแอปครั้งแรก
registerServiceWorker();
