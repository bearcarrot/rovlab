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
const SETTINGS_ITEM: NavItem = { to: "/settings", label: "ตั้งค่า", icon: SettingsIcon };

export function Sidebar() {
  const { isAdmin } = useIsAdmin();
  const contactNew = useAdminContactCount();
  const patchUnread = usePatchUnread();

  // รายการโปรด / ตั้งค่า / แอดมิน อยู่กลุ่มเดียวกัน (ติดกัน ไม่มีช่องว่างคั่น)
  const groups = NAV_GROUPS.map((group) =>
    group.label === "ของฉัน"
      ? { ...group, items: [...group.items, SETTINGS_ITEM, ...(isAdmin ? [ADMIN_ITEM] : [])] }
      : group
  );

  return (
    <aside className="sticky top-0 hidden h-dvh w-[17rem] shrink-0 border-r border-border/80 bg-bg-surface/95 shadow-[8px_0_28px_rgba(0,0,0,0.08)] backdrop-blur-xl lg:flex lg:flex-[0_0_17rem] lg:min-w-[17rem] lg:flex-col">
      <div className="flex h-16 items-center gap-3 border-b border-border/70 px-5">
        {/* ไอคอน 64px (v1/logo-64.webp บน R2 ดู LOGO_64_URL) ไม่ใหญ่เกินกว่าที่แสดง (PSI) — ชื่อแบรนด์อยู่ในข้อความข้างเคียง */}
        <img src={LOGO_64_URL} alt="RoV LAB" width={36} height={36} className="h-9 w-9 shrink-0" />
        <span className="min-w-0 truncate font-display text-base font-semibold tracking-tight">RoV LAB</span>
      </div>
      <nav aria-label="เมนูหลัก" className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-5 pb-6">
        {groups.map((group) => (
          <section key={group.label}>
            {!(group.label === "หน้าหลัก" || group.label === "ของฉัน") && (
              <p className="block shrink-0 whitespace-nowrap px-3 pb-2 text-[10px] leading-3 font-semibold tracking-[0.14em] text-text-faint [font-size:10px!important] [line-height:12px!important] [text-size-adjust:none]">{group.label}</p>
            )}
            <ul className="space-y-1">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex min-h-10 items-center gap-3 rounded-xl border-l-2 border-transparent px-3 py-2.5 text-sm text-text-muted transition-all hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                        isActive && "border-l-accent bg-accent/10 font-medium text-accent"
                      )
                    }
                  >
                    <Icon className="h-[18px] w-[18px] flex-none" strokeWidth={1.9} />
                    <span className="min-w-0 whitespace-nowrap">{label}</span>
                    {to === "/patch-notes" && patchUnread && (
                      <>
                        <span aria-hidden="true" className="ml-auto h-2 w-2 shrink-0 rounded-full bg-loss shadow-[0_0_0_3px_rgba(239,68,68,0.12)]" />
                        <span className="sr-only">มีแพตช์ใหม่ที่ยังไม่ได้อ่าน</span>
                      </>
                    )}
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
      <InstallAppButton />
    </aside>
  );
}
