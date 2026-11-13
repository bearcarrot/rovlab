import { Menu, User } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useMyAvatar } from "@/features/profile/useMyAvatar";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { RankToggle } from "@/components/layout/RankToggle";
import { UserAvatar } from "@/components/UserAvatar";

export function Header({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const { user } = useAuth();
  const avatarUrl = useMyAvatar();

  return (
    <header
      className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border/80 bg-bg/90 px-3 shadow-[0_4px_20px_rgba(0,0,0,0.10)] backdrop-blur-xl sm:px-4 lg:h-16 lg:px-6"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <button
        onClick={onOpenDrawer}
        className="-ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-bg-surface/70 text-text-muted transition hover:border-accent/40 hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
        aria-label="เปิดเมนู"
      >
        <Menu className="h-5 w-5" />
      </button>

      <Link to="/" aria-label="RoV LAB หน้าแรก" className="flex min-w-0 shrink-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden">
        <img src="/v1/logo-64.webp" alt="" width={30} height={30} className="h-[30px] w-[30px] shrink-0" />
        <span className="truncate font-display text-sm font-semibold tracking-tight text-text">RoV LAB</span>
      </Link>

      <div className="flex-1" />

      <RankToggle />

      {/* bell sits to the left of the profile button (renders only when signed in) */}
      <NotificationBell />

      <Link
        to={user ? "/profile" : "/login"}
        className="shrink-0 rounded-full transition hover:ring-2 hover:ring-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label="โปรไฟล์"
      >
        {/* photo when the user has one; otherwise the original user icon */}
        <UserAvatar name="โปรไฟล์" url={avatarUrl} fallback={<User className="h-4 w-4" />} className="h-9 w-9 text-text-muted" />
      </Link>
    </header>
  );
}
