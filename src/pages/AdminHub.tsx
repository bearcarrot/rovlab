import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Admin } from "@/pages/Admin";
import { AdminAnnouncements } from "@/pages/AdminAnnouncements";
import { AdminCoachFeedback } from "@/pages/AdminCoachFeedback";
import { AdminCommunity, type CommunityTab } from "@/pages/AdminCommunity";
import { AdminContact } from "@/pages/AdminContact";
import { AdminContentReports } from "@/pages/AdminContentReports";
import { AdminFriendReports } from "@/pages/AdminFriendReports";
import { AdminDashboard, type DashboardTarget } from "@/pages/AdminDashboard";
import { AdminGameData } from "@/pages/AdminGameData";
import { AdminImportData } from "@/pages/AdminImportData";
import { AdminMaintenance } from "@/pages/AdminMaintenance";
import { AdminSponsors } from "@/pages/AdminSponsors";
import { AdminUsers } from "@/pages/AdminUsers";
import { AdminVerifiedRank } from "@/pages/AdminVerifiedRank";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useIsSuperAdmin } from "@/features/auth/useIsSuperAdmin";
import { useAdminMenuCounts } from "@/features/auth/useAdminMenuCounts";
import type { AdminMenuCounts } from "@/features/auth/adminMenuCounts";
import { usePersistedState } from "@/hooks/usePersistedState";
import { useToast } from "@/components/ui/toast";
import { onEdgePurgeProblem } from "@/services/edgeCache";

type Mode = "dashboard" | "users" | "coach" | "contact" | "reports" | "friendReports" | "settings" | "game" | "community" | "edit" | "import" | "rank";
type SettingsTab = "announce" | "sponsors" | "maintenance";
const SETTINGS_TABS: [SettingsTab, string][] = [
  ["announce", "ประกาศ"],
  ["sponsors", "ผู้สนับสนุน"],
  ["maintenance", "บำรุงรักษา"],
];
// Tab badges: which count each queue tab shows, and its screen-reader text (counts: useAdminMenuCounts, one shared request).
const TAB_BADGE: Partial<Record<Mode, [keyof AdminMenuCounts, string]>> = {
  rank: ["verifiedRank", "มีคำขอ Verified Rank รอตรวจ"],
  coach: ["coach", "มีรีวิว Coach AI รอตรวจ"],
  contact: ["contact", "มีข้อความใหม่"],
  reports: ["communityReports", "มีรายงาน Community ใหม่"],
};
// /admin?tab=… from an Admin Alert push (docs/WEB_PUSH.md, #542). Only these queue tabs; anything else is ignored.
// This only picks the tab: the page still shows <Admin /> to non-admins and every query is checked by RLS/RPCs.
const PUSH_TABS: Record<string, Mode> = { reports: "reports", rank: "rank", contact: "contact" };
const MODES: [Mode, string][] = [
  ["dashboard", "Dashboard"],
  ["users", "ผู้ใช้"],
  ["rank", "Verified Rank"],
  ["coach", "รีวิว Coach AI"],
  ["contact", "ข้อความติดต่อ"],
  ["reports", "รายงาน Community"],
  ["friendReports", "รายงานผู้เล่น"],
  ["community", "Community"],
  ["game", "ฐานข้อมูลเกม"],
  ["edit", "แก้ไขข้อมูล"],
  ["settings", "ตั้งค่า"],
  ["import", "นำเข้าข้อมูล"],
];

// หน้า /admin: สลับระหว่าง "Dashboard", "ผู้ใช้", "Verified Rank", "รีวิว Coach AI", "ข้อความติดต่อ", "ตั้งค่า" (ประกาศ/ผู้สนับสนุน/บำรุงรักษา), "ฐานข้อมูลเกม" (ไอเทม/รูน/สกิลชาเลนเจอร์/พลังแฝง พร้อมสถานะการยืนยัน และแรงค์ — จัดการรูป/ชื่อ/ลำดับของแรงค์ที่ใช้ใน Verified Rank), "Community" (ซ่อน/ลบถาวร Community Draft, Community Tier List และ Item Build ที่ผู้ใช้เผยแพร่ + ชิปย่อย "Combo": เพิ่ม Combo แนะนำ / ตั้ง Combo ของ Community เป็นแนะนำ / ซ่อน / แก้ / ลบ), "แก้ไขข้อมูล" (ชิป "บิลด์" อยู่แรก — เลือกฮีโร่/บิลด์ครั้งเดียว แล้วแก้ข้อมูลบิลด์/ไอเทม/รูน/สกิลชาเลนเจอร์/พลังแฝงในหน้าเดียว ตามด้วยตารางที่เหลือ) และ "นำเข้าข้อมูล" (สถิติแรงก์ / ปรับสมดุล / สกิล — ดึงจากเกมโดยตรงหรือเลือกไฟล์ JSON)
// แท็บนำเข้าข้อมูลแสดงเฉพาะ Super Admin (แอดมินธรรมดาไม่เห็น) — ซ่อนแท็บฝั่งหน้าเท่านั้น การดึงจากเกมบังคับที่ Edge Function game-fetch
// คนที่ไม่ใช่แอดมินจะเห็นข้อความไม่มีสิทธิ์จาก <Admin /> เหมือนเดิม
// โหมดที่เปิดอยู่จำไว้ (sessionStorage) รีเฟรชแล้วกลับมาที่โหมดเดิม
export function AdminHub() {
  const { isAdmin } = useIsAdmin();
  const { isSuperAdmin, checking: checkingSuper } = useIsSuperAdmin();
  const adminCounts = useAdminMenuCounts();
  const [saved, setMode] = usePersistedState<Mode>("admin:mode", "dashboard");
  // เปิด Community จากการ์ด "Combo ที่ซ่อนอยู่" ใน Dashboard ให้เริ่มที่ชิป Combo เลย (กดแท็บโหมดเองจะกลับไปเริ่มที่ Draft)
  const [communityStart, setCommunityStart] = useState<CommunityTab | undefined>(undefined);
  const [selectedAdminUserId, setSelectedAdminUserId] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  // Admin Alert push → /admin?tab=reports|rank|contact: open that queue once the role is known, then drop the param
  // (so a refresh or the back button does not keep forcing the tab). Non-admins keep the param until they are admins, which is never.
  useEffect(() => {
    const target = PUSH_TABS[params.get("tab") ?? ""];
    if (!target || !isAdmin) return;
    setMode(target);
    setCommunityStart(undefined);
    setSelectedAdminUserId(null);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("tab");
        return next;
      },
      { replace: true },
    );
  }, [params, isAdmin, setMode, setParams]);
  // บันทึกในหน้าแอดมินจะล้าง cache ของ Cloudflare ให้อัตโนมัติ (services/edgeCache.ts) แจ้งเฉพาะตอนที่ล้างไม่ผ่าน
  useEffect(
    () =>
      onEdgePurgeProblem((outcome) =>
        toast.error(
          outcome === "rate_limited"
            ? "ล้าง cache หน้าเว็บถี่เกินไป รอ 1 นาทีแล้วกด “ล้าง cache ทั้งหมด” ในตั้งค่า › บำรุงรักษา"
            : "ล้าง cache หน้าเว็บไม่สำเร็จ ผู้เข้าชมอาจยังเห็นข้อมูลเก่า กด “ล้าง cache ทั้งหมด” ในตั้งค่า › บำรุงรักษา",
        ),
      ),
    [toast],
  );
  const savedRaw = saved as string;
  const [settingsTab, setSettingsTab] = usePersistedState<SettingsTab>(
    "admin:settings-tab",
    savedRaw === "sponsors" ? "sponsors" : savedRaw === "maintenance" ? "maintenance" : "announce"
  );
  // "balance" เคยเป็นแท็บแยก (รวมเข้ากับ "import" แล้ว), "rankAssets" (จัดการแรงค์) ย้ายไปอยู่ในแท็บ "ฐานข้อมูลเกม", "combo" ย้ายไปอยู่ในแท็บ "Community" และ "build" (บิลด์) ย้ายไปเป็นชิปแรกในแท็บ "แก้ไขข้อมูล" — ค่าที่จำไว้เดิมให้ไปแท็บใหม่
  const restored: Mode =
    savedRaw === "balance"
      ? "import"
      : savedRaw === "rankAssets"
        ? "game"
        : savedRaw === "combo"
          ? "community"
          : savedRaw === "build"
            ? "edit"
            : savedRaw === "announce" || savedRaw === "sponsors" || savedRaw === "maintenance"
              ? "settings"
              : saved;
  // แท็บนำเข้าข้อมูลเห็นเฉพาะ Super Admin
  const modes = MODES.filter(([k]) => k !== "import" || isSuperAdmin);
  // ระหว่างตรวจสิทธิ์ไม่เด้งไป Dashboard (กันหน้ากระพริบและยิงข้อมูลเกิน) คนที่ไม่ใช่ Super Admin จะถูกพาไป Dashboard
  const mode: Mode =
    restored === "import" && checkingSuper ? "import" : modes.some(([k]) => k === restored) ? restored : "dashboard";
  const barRef = useRef<HTMLDivElement>(null);

  function openFromDashboard(target: DashboardTarget) {
    if (target === "combo") {
      setCommunityStart("combo");
      setMode("community");
    } else {
      setMode(target);
    }
  }

  // บนมือถือแถบแท็บเลื่อนแนวนอนได้ (กันข้อความไทยยาวไม่มีช่องว่างล้น/ถูกตัด) เลื่อนให้แท็บที่เปิดอยู่มาอยู่กลางแถบ
  useEffect(() => {
    const bar = barRef.current;
    const el = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (bar && el) bar.scrollTo({ left: el.offsetLeft - (bar.clientWidth - el.offsetWidth) / 2, behavior: "smooth" });
  }, [mode, isAdmin, isSuperAdmin]);

  function openActivityUser(userId: string) {
    setSelectedAdminUserId(userId);
    setMode("users");
  }

  if (!isAdmin) return <Admin group="rest" />;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">
      <div ref={barRef} className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div
          role="tablist"
          aria-label="โหมดแอดมิน"
          className="relative flex w-max min-w-full gap-1.5 rounded-2xl border border-border bg-bg-surface p-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.10)]"
        >
          {modes.map(([k, label], index) => (
            <button
              key={k}
              id={`admin-tab-${k}`}
              type="button"
              role="tab"
              aria-selected={mode === k}
              aria-controls="admin-mode-panel"
              tabIndex={mode === k ? 0 : -1}
              onClick={() => {
                setCommunityStart(undefined);
                setSelectedAdminUserId(null);
                setMode(k);
              }}
              onKeyDown={(event) => {
                const nextIndex = event.key === "ArrowRight" ? (index + 1) % modes.length
                  : event.key === "ArrowLeft" ? (index - 1 + modes.length) % modes.length
                  : event.key === "Home" ? 0
                  : event.key === "End" ? modes.length - 1 : -1;
                if (nextIndex < 0) return;
                event.preventDefault();
                const nextMode = modes[nextIndex][0];
                setCommunityStart(undefined);
                setSelectedAdminUserId(null);
                setMode(nextMode);
                document.getElementById(`admin-tab-${nextMode}`)?.focus();
              }}
              className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-md px-3 text-xs transition sm:text-sm ${
                mode === k ? "bg-accent font-medium text-accent-fg" : "text-text-muted hover:text-text"
              }`}
            >
              {label}
              {(() => {
                const badge = TAB_BADGE[k];
                const n = badge ? adminCounts[badge[0]] : 0;
                if (!badge || n <= 0) return null;
                return (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-loss px-1 align-middle text-[10px] font-semibold leading-none text-white"
                    >
                      {n > 99 ? "99+" : n}
                    </span>
                    <span className="sr-only">
                      {" "}{badge[1]} {n} รายการ
                    </span>
                  </>
                );
              })()}
            </button>
          ))}
        </div>
      </div>
      <div id="admin-mode-panel" role="tabpanel" aria-labelledby={`admin-tab-${mode}`} tabIndex={0}>
      {mode === "reports" ? (
        <AdminContentReports />
      ) : mode === "friendReports" ? (
        <AdminFriendReports />
      ) : mode === "dashboard" ? (
        <AdminDashboard onOpen={openFromDashboard} onOpenUser={openActivityUser} />
      ) : mode === "users" ? (
        <AdminUsers initialSelectedId={selectedAdminUserId} />
      ) : mode === "coach" ? (
        <AdminCoachFeedback />
      ) : mode === "contact" ? (
        <AdminContact />
      ) : mode === "settings" ? (
        <div className="space-y-4">
          <nav aria-label="ตั้งค่า" className="flex flex-wrap gap-2">
            {SETTINGS_TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSettingsTab(key)}
                aria-current={settingsTab === key ? "page" : undefined}
                className={`min-h-10 rounded-xl border px-4 text-sm font-medium transition ${
                  settingsTab === key
                    ? "border-accent bg-accent font-medium text-accent-fg"
                    : "border-border bg-bg-surface text-text-muted hover:border-text-faint hover:text-text"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
          {settingsTab === "announce" ? (
            <AdminAnnouncements />
          ) : settingsTab === "sponsors" ? (
            <AdminSponsors />
          ) : (
            <AdminMaintenance />
          )}
        </div>
      ) : mode === "game" ? (
        <AdminGameData />
      ) : mode === "community" ? (
        <AdminCommunity initialTab={communityStart} />
      ) : mode === "edit" ? (
        <Admin group="rest" />
      ) : mode === "rank" ? (
        <AdminVerifiedRank />
      ) : isSuperAdmin ? (
        <AdminImportData />
      ) : (
        <p className="py-8 text-center text-sm text-text-muted">กำลังตรวจสอบสิทธิ์...</p>
      )}
      </div>
    </div>
  );
}
