import { NavLink } from "react-router-dom";
import {
  X,
  BarChart3,
  ClipboardList,
  ListOrdered,
  Swords,
  Scale,
  NotebookPen,
  Hammer,
  Handshake,
  Library,
  ScrollText,
  BookOpen,
  Heart,
  Home,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { HeroHelmetIcon } from "@/components/HeroHelmetIcon";
import { cn } from "@/lib/utils";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useAdminContactCount } from "@/features/auth/useAdminContactCount";
import { InstallAppButton } from "@/features/pwa/InstallApp";

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };

// จัดกลุ่มเมนูตามลักษณะการใช้งาน โดยคงปลายทางและไอคอนเดิมทั้งหมด
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "หน้าหลัก",
    items: [{ to: "/", label: "หน้าแรก", icon: Home, end: true }],
  },
  {
    label: "เครื่องมือการแข่งขัน",
    items: [
      { to: "/draft", label: "Draft Assistant", icon: NotebookPen },
      { to: "/tier-list", label: "Tier List", icon: ListOrdered },
      { to: "/counter-pick", label: "Counter Pick", icon: Swords },
      { to: "/combo", label: "Combo", icon: Handshake },
      { to: "/matchup", label: "Matchup", icon: Scale },
    ],
  },
  {
    label: "ข้อมูลเกม",
    items: [
      { to: "/heroes", label: "ฮีโร่ทั้งหมด", icon: HeroHelmetIcon },
      { to: "/build", label: "Item Build", icon: Hammer },
      { to: "/game-data", label: "คลังข้อมูลเกม", icon: Library },
      { to: "/patch-notes", label: "Patch Notes", icon: ScrollText },
    ],
  },
  {
    label: "วิเคราะห์และเรียนรู้",
    items: [
      { to: "/stats", label: "สถิติ", icon: BarChart3 },
      { to: "/matches", label: "วิเคราะห์เกม", icon: ClipboardList },
      { to: "/learn", label: "คู่มือ", icon: BookOpen },
    ],
  },
  {
    label: "ของฉัน",
    items: [{ to: "/favorites", label: "รายการโปรด", icon: Heart }],
  },
];

const ADMIN_ITEM: NavItem = { to: "/admin", label: "แอดมิน", icon: ShieldCheck };

export function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isAdmin } = useIsAdmin();
  const contactNew = useAdminContactCount();

  return (
    // PSI/axe (aria-hidden-focus): ไม่ใช้ aria-hidden กับ wrapper ที่มีลิงก์/ปุ่มข้างใน
    // ใช้ visibility:hidden ตอนปิดแทน — ถอดออกจาก accessibility tree และ tab order ทั้งหมดในที-เดียว
    // transition-[visibility] ทำให้ visibility เปลี่ยนเป็น hidden หลังแอนิเมชันปิด (200ms) จบ ส่วนตอนเปิดจะเป็น visible ทันที
    <div
      className={cn(
        "fixed inset-0 z-40 transition-[visibility] duration-200 lg:hidden",
        open ? "pointer-events-auto visible" : "pointer-events-none invisible"
      )}
    >
      <div
        onClick={onClose}
        className={cn(
          "absolute inset-0 bg-black/60 transition-opacity",
          open ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        className={cn(
          "absolute inset-y-0 left-0 w-72 max-w-[80vw] overflow-y-auto border-r border-border bg-bg-surface transition-transform duration-200",
          open ? "translate-x-0" : "-translate-x-full"
        )}
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <img src="/v1/logo-64.webp" alt="RoV LAB" width={32} height={32} className="h-8 w-8 shrink-0" />
            <span className="font-display text-lg font-semibold">RoV LAB</span>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-text-muted"
            aria-label="ปิดเมนู"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav aria-label="เมนูหลัก" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-6">
          {NAV_GROUPS.map((group) => (
            <section key={group.label}>
              <h2 className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-text-faint">
                {group.label}
              </h2>
              <div className="space-y-0.5">
                {group.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm text-text-muted",
                        isActive && "bg-bg-raised text-text font-medium"
                      )
                    }
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                    {label}
                  </NavLink>
                ))}
              </div>
            </section>
          ))}
          {isAdmin && (
            <section>
              <h2 className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-text-faint">
                จัดการระบบ
              </h2>
              <NavLink
                to={ADMIN_ITEM.to}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-2.5 rounded-lg px-2.5 py-2.5 text-sm text-text-muted",
                    isActive && "bg-bg-raised text-text font-medium"
                  )
                }
              >
                <ADMIN_ITEM.icon className="h-4 w-4" strokeWidth={2} />
                {ADMIN_ITEM.label}
                {contactNew > 0 && (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-loss px-1 text-[10px] font-semibold leading-none text-white"
                    >
                      {contactNew > 99 ? "99+" : contactNew}
                    </span>
                    <span className="sr-only">มีข้อความติดต่อใหม่ {contactNew} รายการ</span>
                  </>
                )}
              </NavLink>
            </section>
          )}
        </nav>
        {/* ติดตั้งเป็นแอป: แยกจากเมนูนำทางด้วยเส้นคั่น; ซ่อนเองเมื่อติดตั้งแล้ว (standalone) */}
        <InstallAppButton onClose={onClose} />
      </div>
    </div>
  );
}
