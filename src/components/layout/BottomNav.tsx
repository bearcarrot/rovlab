import { NavLink } from "react-router-dom";
import { Home, ListOrdered, NotebookPen, BarChart3, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";

// Order: Home · Tier List · Draft Assistant · Stats · More (drawer).
// Heroes stays reachable from the drawer / sidebar and the Home page.
const ITEMS = [
  { to: "/", label: "หน้าแรก", icon: Home, end: true },
  { to: "/tier-list", label: "Tier List", icon: ListOrdered },
  { to: "/draft", label: "Draft Assistant", icon: NotebookPen },
  { to: "/stats", label: "สถิติ", icon: BarChart3 },
];

// "Draft Assistant" is too wide for one line on narrow phones (5 equal columns),
// so labels use leading-tight + text-center and may wrap to two lines.
const LABEL_CLS = "min-w-0 px-0.5 text-center text-[11px] leading-tight";

export function BottomNav({ onOpenDrawer, drawerOpen }: { onOpenDrawer: () => void; drawerOpen: boolean }) {
  return (
    // The safe-area inset is padding on the outer <nav>; the button row inside has its
    // own fixed h-16. Previously h-16 + paddingBottom lived on the same box (border-box),
    // so on iPhones with a home indicator the content area shrank to ~30px and the
    // icons sat against the top border.
    <nav
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg-surface/95 backdrop-blur lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="flex h-16">
        {ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 border-t-2 border-transparent pt-0.5 text-text-faint transition-colors hover:text-text",
                isActive && "border-accent text-accent"
              )
            }
          >
            <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
            <span className={LABEL_CLS}>{t(label)}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label={t("เพิ่มเติม")}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          aria-controls="mobile-navigation-drawer"
          className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 border-t-2 border-transparent pt-0.5 text-text-faint transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
        >
          <Menu className="h-5 w-5 shrink-0" strokeWidth={2} />
          <span className={LABEL_CLS}>{t("เพิ่มเติม")}</span>
        </button>
      </div>
    </nav>
  );
}
