import { Fragment } from "react";
import { NavLink } from "react-router-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { LOGO_64_URL } from "@/lib/siteConfig";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useAdminMenuCounts } from "@/features/auth/useAdminMenuCounts";
import { InstallAppButton } from "@/features/pwa/InstallApp";
import { WhatsNewButton } from "@/features/whatsNew/WhatsNewButton";
import { usePatchUnread } from "@/hooks/usePatchUnread";
import { navGroupsFor, NavItemBadge, SETTINGS_PATH } from "@/components/layout/nav";
import { t } from "@/i18n";

export function MobileDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { isAdmin } = useIsAdmin();
  const adminCounts = useAdminMenuCounts();
  const patchUnread = usePatchUnread();

  const groups = navGroupsFor(isAdmin);

  return (
    // PSI/axe (aria-hidden-focus): ไม่ใช้ aria-hidden กับ wrapper ที่มีลิงก์/ปุ่มข้างใน
    // ใช้ visibility:hidden ตอนปิดแทน — ถอดออกจาก accessibility tree และ tab order ทั้งหมดในที-เดียว
    // transition-[visibility] ทำให้ visibility เปลี่ยนเป็น hidden หลังแอนิเมชันปิด (200ms) จบ ส่วนตอนเปิดจะเป็น visible ทันที
    <div
      className={cn(
        "fixed inset-0 z-50 isolate transition-[visibility] duration-200 lg:hidden",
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
          // text-size-adjust is inherited: menu text keeps its size when a modal / Coach AI locks page scroll (tests/ui/menuTextSize)
          "absolute inset-y-0 left-0 flex w-[min(19rem,88vw)] flex-col overflow-y-auto border-r border-border/80 bg-bg-surface shadow-[20px_0_60px_rgba(0,0,0,0.28)] transition-transform duration-200 [text-size-adjust:none] [-webkit-text-size-adjust:none]",
          open ? "translate-x-0" : "-translate-x-full"
        )}
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-border/70 px-4">
          <div translate="no" className="flex items-center gap-2.5">
            <img src={LOGO_64_URL} alt="RoV LAB" width={32} height={32} className="h-8 w-8 shrink-0" />
            <span className="block font-display text-base font-semibold">RoV LAB</span>
          </div>
          <button
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-bg-raised text-text-muted transition hover:border-accent/40 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={t("ปิดเมนู")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav aria-label={t("เมนูหลัก")} className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-5 pb-6">
          {groups.map((group) => (
            <section key={group.label}>
              {group.showLabel && (
                <h2 className="px-3 pb-2 text-xs font-semibold tracking-[0.1em] text-text-faint">
                  {t(group.label)}
                </h2>
              )}
              <div className="space-y-1">
                {group.items.map(({ to, label, icon: Icon, end }) => (
                  <Fragment key={to}>
                  <NavLink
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
                    {t(label)}
                    <NavItemBadge to={to} patchUnread={patchUnread} admin={adminCounts} />
                  </NavLink>
                  {to === SETTINGS_PATH && <WhatsNewButton onClose={onClose} />}
                  </Fragment>
                ))}
              </div>
            </section>
          ))}

        </nav>
        {/* ติดตั้งเป็นแอป: แยกจากเมนูนำทางด้วยเส้นคั่น; ซ่อนเองเมื่อติดตั้งแล้ว (standalone) */}
        <InstallAppButton onClose={onClose} />
      </div>
    </div>
  );
}
