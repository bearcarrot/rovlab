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
  Settings as SettingsIcon,
  type LucideIcon,
} from "lucide-react";
import { HeroHelmetIcon } from "@/components/HeroHelmetIcon";
import { cn } from "@/lib/utils";
import { LOGO_64_URL } from "@/lib/siteConfig";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useAdminContactCount } from "@/features/auth/useAdminContactCount";
import { InstallAppButton } from "@/features/pwa/InstallApp";
import { usePatchUnread } from "@/hooks/usePatchUnread";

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
const SETTINGS_ITEM: NavItem = { to: "/settings", label: "ตั้งค่า", icon: SettingsIcon };

export function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isAdmin } = useIsAdmin();
  const contactNew = useAdminContactCount();
  const patchUnread = usePatchUnread();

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
          "absolute inset-0 bg-black/65 backdrop-blur-[2px] transition-opacity",
          open ? "opacity-100" : "opacity-0"
        )}
      />
      <div
        className={cn(
          "absolute inset-y-0 left-0 flex w-[min(19rem,88vw)] flex-col overflow-y-auto border-r border-border/80 bg-bg-surface shadow-[20px_0_60px_rgba(0,0,0,0.28)] transition-transform duration-200",
          open ? "translate-x-0" : "-translate-x-full"
        )}
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border/70 px-4">
          <div className="flex items-center gap-2.5">
            <img src={LOGO_64_URL} alt="RoV LAB" width={32} height={32} className="h-8 w-8 shrink-0" />
            <span className="block font-display text-base font-semibold">RoV LAB</span>
          </div>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-bg-raised text-text-muted transition hover:border-accent/40 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label="ปิดเมนู"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav aria-label="เมนูหลัก" className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-5 pb-6">
          {NAV_GROUPS.map((group) => (
            <section key={group.label}>
              <h2 className="px-3 pb-2 text-[10px] font-semibold tracking-[0.14em] text-text-faint">
                {group.label}
              </h2>
              <div className="space-y-1">
                {group.items.map(({ to, label, icon: Icon, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    onClick={onClose}
                    className={({ isActive }) =>
                      cn(
                        "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                        isActive && "bg-accent/10 font-medium text-accent"
                      )
                    }
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
                    {label}
                    {to === "/patch-notes" && patchUnread && (
                      <>
                        <span aria-hidden="true" className="ml-auto h-2 w-2 shrink-0 rounded-full bg-loss shadow-[0_0_0_3px_rgba(239,68,68,0.12)]" />
                        <span className="sr-only">มีแพตช์ใหม่ที่ยังไม่ได้อ่าน</span>
                      </>
                    )}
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
                    "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                    isActive && "bg-accent/10 font-medium text-accent"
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
          <section>
            <h2 className="px-3 pb-2 text-[10px] font-semibold tracking-[0.14em] text-text-faint">ระบบ</h2>
            <NavLink
              to={SETTINGS_ITEM.to}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  isActive && "bg-accent/10 font-medium text-accent"
                )
              }
            >
              <SETTINGS_ITEM.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.9} />
              {SETTINGS_ITEM.label}
            </NavLink>
          </section>
        </nav>
        {/* ติดตั้งเป็นแอป: แยกจากเมนูนำทางด้วยเส้นคั่น; ซ่อนเองเมื่อติดตั้งแล้ว (standalone) */}
        <InstallAppButton onClose={onClose} />
      </div>
    </div>
  );
}
