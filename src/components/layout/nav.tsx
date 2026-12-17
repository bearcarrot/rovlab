import {
  Home,
  Map,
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
  UsersRound,
  Settings as SettingsIcon,
  type LucideIcon,
} from "lucide-react";
import { HeroHelmetIcon } from "@/components/HeroHelmetIcon";
import { NO_ADMIN_COUNTS, adminCountParts, adminMenuTotal, type AdminMenuCounts } from "@/features/auth/adminMenuCounts";
import { t } from "@/i18n";

// เมนูหลักชุดเดียวของทั้งแอป: Sidebar (เดสก์ท็อป) และ MobileDrawer (มือถือ) อ่านจากที่นี่
// เพิ่ม/ย้าย/เปลี่ยนชื่อเมนูที่ไฟล์นี้ที่เดียว (BottomNav มี 4 ช่องคงที่แยกต่างหาก)

export type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };
export type NavGroup = { label: string; items: NavItem[]; showLabel: boolean };

const NAV_GROUPS: NavGroup[] = [
  {
    label: "หน้าหลัก",
    showLabel: false,
    items: [{ to: "/", label: "หน้าแรก", icon: Home, end: true }],
  },
  {
    label: "เครื่องมือการแข่งขัน",
    showLabel: true,
    items: [
      { to: "/draft", label: "Draft Assistant", icon: NotebookPen },
      { to: "/tier-list", label: "Tier List", icon: ListOrdered },
      { to: "/counter-pick", label: "Counter Pick", icon: Swords },
      { to: "/combo", label: "Combo", icon: Handshake },
      { to: "/matchup", label: "Matchup", icon: Scale },
      { to: "/macro", label: "Macro Planner", icon: Map },
    ],
  },
  {
    label: "ข้อมูลเกม",
    showLabel: true,
    items: [
      { to: "/heroes", label: "ฮีโร่ทั้งหมด", icon: HeroHelmetIcon },
      { to: "/build", label: "Item Build", icon: Hammer },
      { to: "/game-data", label: "คลังข้อมูลเกม", icon: Library },
      { to: "/patch-notes", label: "Patch Notes", icon: ScrollText },
    ],
  },
  {
    label: "วิเคราะห์และเรียนรู้",
    showLabel: true,
    items: [
      { to: "/stats", label: "สถิติ", icon: BarChart3 },
      { to: "/matches", label: "วิเคราะห์เกม", icon: ClipboardList },
      { to: "/learn", label: "คู่มือ", icon: BookOpen },
    ],
  },
  {
    label: "ชุมชนผู้เล่น",
    showLabel: true,
    items: [{ to: "/find-friend", label: "หาเพื่อนเล่น", icon: UsersRound }],
  },
  {
    label: "ของฉัน",
    showLabel: false,
    items: [{ to: "/favorites", label: "รายการโปรด", icon: Heart }],
  },
];

export const SETTINGS_PATH = "/settings";
const SETTINGS_ITEM: NavItem = { to: SETTINGS_PATH, label: "ตั้งค่า", icon: SettingsIcon };
const ADMIN_ITEM: NavItem = { to: "/admin", label: "แอดมิน", icon: ShieldCheck };

/** รายการโปรด / ตั้งค่า / แอดมิน อยู่กลุ่ม "ของฉัน" ติดกัน (แอดมินเห็นเฉพาะผู้มีสิทธิ์ — สิทธิ์จริงตรวจที่ DB) */
export function navGroupsFor(isAdmin: boolean): NavGroup[] {
  return NAV_GROUPS.map((group) =>
    group.label === "ของฉัน"
      ? { ...group, items: [...group.items, SETTINGS_ITEM, ...(isAdmin ? [ADMIN_ITEM] : [])] }
      : group
  );
}

/** ป้ายท้ายเมนู: จุดแดงแพตช์ใหม่ (/patch-notes) และตัวนับข้อความติดต่อใหม่ (/admin) */
export function NavItemBadge({ to, patchUnread, admin = NO_ADMIN_COUNTS }: { to: string; patchUnread: boolean; admin?: AdminMenuCounts }) {
  if (to === "/patch-notes" && patchUnread) {
    return (
      <>
        <span aria-hidden="true" className="ml-auto h-2 w-2 shrink-0 rounded-full bg-loss shadow-[0_0_0_3px_rgb(var(--loss)/0.12)]" />
        <span className="sr-only">{t("มีแพตช์ใหม่ที่ยังไม่ได้อ่าน")}</span>
      </>
    );
  }
  // แอดมิน: รวมทุกคิวที่รอจัดการ (ข้อความติดต่อ, Verified Rank, รีวิว Coach AI, รายงาน Community) · แยกตัวเลขอยู่ที่แท็บในหน้า /admin
  const adminCount = adminMenuTotal(admin);
  if (to === "/admin" && adminCount > 0) {
    return (
      <>
        <span
          aria-hidden="true"
          className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-loss px-1 text-[10px] font-semibold leading-none text-white"
        >
          {adminCount > 99 ? "99+" : adminCount}
        </span>
        <span className="sr-only">{adminCountParts(admin).join(" · ")}</span>
      </>
    );
  }
  return null;
}
