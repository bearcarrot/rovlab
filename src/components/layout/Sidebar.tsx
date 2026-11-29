import { Fragment } from "react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { LOGO_64_URL } from "@/lib/siteConfig";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useAdminContactCount } from "@/features/auth/useAdminContactCount";
import { useAdminPendingRankCount } from "@/features/auth/useAdminQueueCounts";
import { InstallAppButton } from "@/features/pwa/InstallApp";
import { WhatsNewButton } from "@/features/whatsNew/WhatsNewButton";
import { usePatchUnread } from "@/hooks/usePatchUnread";
import { navGroupsFor, NavItemBadge, SETTINGS_PATH } from "@/components/layout/nav";

export function Sidebar() {
  const { isAdmin } = useIsAdmin();
  const contactNew = useAdminContactCount();
  const rankPending = useAdminPendingRankCount();
  const patchUnread = usePatchUnread();

  const groups = navGroupsFor(isAdmin);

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
            {group.showLabel && (
              <p className="block shrink-0 whitespace-nowrap px-3 pb-2 text-xs leading-4 font-semibold tracking-[0.1em] text-text-faint [font-size:12px!important] [line-height:16px!important] [text-size-adjust:none]">{group.label}</p>
            )}
            <ul className="space-y-1">
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <Fragment key={to}>
                <li>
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
                    <NavItemBadge to={to} patchUnread={patchUnread} contactNew={contactNew} rankPending={rankPending} />
                  </NavLink>
                </li>
                {to === SETTINGS_PATH && (
                  <li>
                    <WhatsNewButton />
                  </li>
                )}
                </Fragment>
              ))}
            </ul>
          </section>
        ))}
      </nav>
      <InstallAppButton />
    </aside>
  );
}
