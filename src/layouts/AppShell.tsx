import { Suspense, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { BottomNav } from "@/components/layout/BottomNav";
import { MobileDrawer } from "@/components/layout/MobileDrawer";
import { Footer } from "@/components/layout/Footer";
import { ScrollToTop } from "@/components/layout/ScrollToTop";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AnnouncementPopup } from "@/features/announcements/AnnouncementPopup";
import { WhatsNewPopup } from "@/features/whatsNew/WhatsNewPopup";
import { CoachChatProvider } from "@/features/coach/CoachChatContext";
import { CoachFabLoader } from "@/features/coach/CoachFabLoader";
import { SeasonalEffects } from "@/features/seasonal/SeasonalEffects";
import { useRank, useProSource, useProSourceLabel } from "@/lib/rank";
import { PageLoadingState } from "@/components/layout/PageLoadingState";
import { ConfirmHost } from "@/features/community/confirm";

// App shell: persistent sidebar on desktop, header + bottom nav + slide-out
// drawer on mobile. Every route renders inside <Outlet/> here, followed by the
// shared footer (in normal flow; the footer carries the bottom-nav clearance).
export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const rank = useRank();
  const proSource = useProSource();
  const proSourceLabel = useProSourceLabel();
  const { pathname } = useLocation();

  return (
    <CoachChatProvider>
      <div className="flex min-h-screen min-h-dvh bg-bg">
        <ScrollToTop />
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header onOpenDrawer={() => setDrawerOpen(true)} drawerOpen={drawerOpen} />
          {/* CLS: min-h = 100dvh − ความสูง Header (h-14 มือถือ / h-16 lg) ให้ Footer เริ่มใต้ขอบจอเสมอ
              ไม่งั้น Footer จะติดก้นจอตอนรอข้อมูล แล้วถูกดันตกจอเมื่อเนื้อหาโหลดเสร็จ (layout shift ก้อนใหญ่บนมือถือ) */}
          <main className="min-h-[calc(100dvh-3.5rem)] flex-1 overflow-x-hidden px-4 pb-8 pt-4 sm:px-5 lg:min-h-[calc(100dvh-4rem)] lg:px-6 lg:pt-6">
            {/* key={rank}: switching the all/high toggle remounts the page so every
                useAsync refetches stats for the new bucket (page-local UI state resets).
                max-w-6xl: ไม่ให้เนื้อหายืดเต็มจอในหน้าจอกว้างมาก
                ErrorBoundary: หน้าไหนพังตอน render จะขึ้นข้อความ error แทนจอดำ และล้างเมื่อเปลี่ยน route
                Suspense: หน้าอื่นโหลดแบบ lazy ระหว่างโหลดให้ shell (เมนู/หัว/ท้าย) ยังอยู่คงที่ */}
            <div key={`${rank}:${rank === "pro" ? `${proSource}:${proSourceLabel}` : ""}`} className="mx-auto w-full max-w-6xl">
              <ErrorBoundary resetKey={pathname}>
                <Suspense fallback={<PageLoadingState />}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </div>
          </main>
          <Footer />
        </div>
        <BottomNav onOpenDrawer={() => setDrawerOpen(true)} drawerOpen={drawerOpen} />
        <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
        {/* ปุ่มลอย Coach AI: โผล่เฉพาะหน้าที่ลงทะเบียน Quick Chat (ตอนนี้: รายละเอียดฮีโร่) — โหลดแบบ lazy เฉพาะตอนมี chats */}
        <CoachFabLoader blocked={drawerOpen || pathname === "/find-friend" || pathname === "/profile"} />
        {/* ประกาศจากแอดมิน: popup ตอนเปิดเว็บ (เปิดครั้งเดียวต่อการเปิดหน้าเว็บ ไม่เด้งซ้ำตอนเปลี่ยนหน้า/สลับ all/high)
            ไม่มีประกาศ/กำลังโหลด/โหลดพลาด = ไม่แสดงอะไรเลย และ error ใน popup ไม่ล้มทั้งหน้า (มี boundary เงียบในตัว) */}
        <AnnouncementPopup />
        {/* มีอะไรใหม่: เด้งครั้งเดียวต่อเวอร์ชัน หลังประกาศปิดแล้ว (ไม่ซ้อนกัน) ไม่มี request · โน้ตอยู่ใน features/whatsNew/releases.ts */}
        <WhatsNewPopup />
        {/* กล่องยืนยันกลางของทั้งแอป (confirmDialog ใน features/community/confirm.tsx) — mount ที่นี่ที่เดียว */}
        <ConfirmHost />
        {/* Halloween 2026: เอฟเฟกต์ชั่วคราว เปิดเองเฉพาะ 31 ต.ค. 2026 (ลบทิ้งหลังจบแคมเปญ: บรรทัดนี้ + import ด้านบน + โฟลเดอร์ features/seasonal) */}
        {pathname !== "/admin" && !pathname.startsWith("/admin/") ? <SeasonalEffects /> : null}
      </div>
    </CoachChatProvider>
  );
}
