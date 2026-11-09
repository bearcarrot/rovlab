import { NavLink } from "react-router-dom";
import {
  Home,
  Swords,
  Scale,
  NotebookPen,
  BarChart3,
  ClipboardList,
  ListOrdered,
  BookOpen,
  Heart,
  Hammer,
  Handshake,
  Library,
  ScrollText,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { HeroHelmetIcon } from "@/components/HeroHelmetIcon";
import { cn } from "@/lib/utils";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useAdminContactCount } from "@/features/auth/useAdminContactCount";
import { InstallAppButton } from "@/features/pwa/InstallApp";

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };
type NavGroup = { label: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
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

export function Sidebar() {
  const { isAdmin } = useIsAdmin();
  const contactNew = useAdminContactCount();

  const groups = isAdmin
    ? [...NAV_GROUPS, { label: "จัดการระบบ", items: [ADMIN_ITEM] }]
    : NAV_GROUPS;

  return (
    <aside className="hidden h-dvh w-72 shrink-0 border-r border-border bg-bg-surface lg:sticky lg:top-0 lg:flex lg:flex-col">
      <div className="flex h-16 items-center gap-2.5 px-5">
        {/* ไอคอน 64px (public/v1/logo-64.webp) ไม่ใหญ่เกินกว่าที่แสดง (PSI) — ชื่อแบรนด์อยู่ในข้อความข้างเคียง */}
        <img src="/v1/logo-64.webp" alt="RoV LAB" width={36} height={36} className="h-9 w-9 shrink-0" />
        <span className="font-display text-lg font-semibold tracking-tight">RoV LAB</span>
      </div>
      <nav aria-label="เมนูหลัก" className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        {groups.map((group) => (
          <section key={group.label}>
            <p className="px-2 pb-1.5 text-xs font-medium text-text-faint">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      cn(
                        "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text",
                        isActive && "bg-bg-raised text-text font-medium"
                      )
                    }
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                    {label}
                    {to === "/admin" && contactNew > 0 && (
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
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <InstallAppButton truncateDescription={false} />
    </aside>
  );
}
