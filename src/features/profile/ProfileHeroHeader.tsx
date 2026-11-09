import type { ReactNode } from "react";
import { RankBadge } from "@/components/RankBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";

type ProfileHeroHeaderProps = {
  name: string;
  avatarUrl?: string | null;
  verifiedCategory?: string | null;
  rankCode?: string | null;
  label?: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  eager?: boolean;
};

export function ProfileHeroHeader({
  name,
  avatarUrl,
  verifiedCategory,
  rankCode,
  label = "ROV LAB / PLAYER",
  subtitle,
  actions,
  eager = false,
}: ProfileHeroHeaderProps) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
      <div className="relative h-24 overflow-hidden bg-[radial-gradient(ellipse_at_85%_15%,rgba(232,163,61,0.24),transparent_48%),linear-gradient(120deg,#17191f,#22252d_55%,#17191f)] sm:h-28">
        <div className="absolute -right-8 -top-16 h-48 w-48 rounded-full border border-accent/15" />
        <div className="absolute -right-2 -top-10 h-36 w-36 rounded-full border border-accent/10" />
        <div className="absolute left-4 top-4 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-white/45 sm:left-6 sm:top-5">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {label}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
          <div className="shrink-0 rounded-full bg-bg-raised p-1">
            <UserAvatar
              name={name}
              url={avatarUrl}
              eager={eager}
              className="h-16 w-16 text-xl sm:h-20 sm:w-20 sm:text-2xl"
            />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <h1 className="max-w-full break-words font-display text-xl font-bold tracking-tight text-text sm:text-2xl">
                {name}
              </h1>
              <VerifiedBadge category={verifiedCategory} className="[&>svg]:h-5 [&>svg]:w-5" />
              <RankBadge rank={rankCode} className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            {subtitle && <div className="mt-1 min-w-0 text-xs text-text-faint">{subtitle}</div>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </section>
  );
}
