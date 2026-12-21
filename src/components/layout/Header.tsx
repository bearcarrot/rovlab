import { LogOut, Menu, User, UserRound } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useMyAvatar } from "@/features/profile/useMyAvatar";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { RankToggle } from "@/components/layout/RankToggle";
import { UserAvatar } from "@/components/UserAvatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { t } from "@/i18n";

export function Header({ onOpenDrawer, drawerOpen }: { onOpenDrawer: () => void; drawerOpen: boolean }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const avatarUrl = useMyAvatar();

  return (
    <header
      className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/80 bg-bg/90 px-3 shadow-[0_4px_20px_rgba(0,0,0,0.10)] backdrop-blur-xl sm:px-4 lg:h-16 lg:px-6"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <button
        onClick={onOpenDrawer}
        className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-bg-surface/70 text-text-muted transition hover:border-accent/40 hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
        aria-label={t("เปิดเมนู")}
        aria-haspopup="dialog"
        aria-expanded={drawerOpen}
        aria-controls="mobile-navigation-drawer"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="flex-1" />

      <RankToggle />

      {/* bell sits to the left of the profile button (renders only when signed in) */}
      <NotificationBell />

      {user ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="shrink-0 rounded-full transition hover:ring-2 hover:ring-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              aria-label={t("เมนูบัญชีผู้ใช้")}
            >
              <UserAvatar name={t("โปรไฟล์")} url={avatarUrl} fallback={<User className="h-4 w-4" />} className="h-9 w-9 text-text-muted" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8}>
            <DropdownMenuItem asChild>
              <Link to="/profile"><UserRound />{t("แก้ไขโปรไฟล์")}</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-loss focus:text-loss"
              onSelect={() => { void signOut().then(() => navigate("/")); }}
            >
              <LogOut />{t("ออกจากระบบ")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <Link
          to="/login"
          className="shrink-0 rounded-full transition hover:ring-2 hover:ring-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          aria-label={t("เข้าสู่ระบบ")}
        >
          <UserAvatar name={t("เข้าสู่ระบบ")} url={null} fallback={<User className="h-4 w-4" />} className="h-9 w-9 text-text-muted" />
        </Link>
      )}
    </header>
  );
}
