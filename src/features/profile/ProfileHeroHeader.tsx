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
  /** undefined = hide the bio block; empty/blank = show the placeholder. */
  bio?: string | null;
  /** undefined = hide the stat (e.g. count not loaded yet). */
  followers?: number;
  actions?: ReactNode;
  eager?: boolean;
};

// Shared profile card used by the public profile (/players/:id) and the edit page (/profile).
export function ProfileHeroHeader({
  name,
  avatarUrl,
  verifiedCategory,
  rankCode,
  label = "ROV LAB / PLAYER",
  subtitle,
  bio,
  followers,
  actions,
  eager = false,
}: ProfileHeroHeaderProps) {
  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.14)]">
      <div className="relative h-28 overflow-hidden bg-[#17191f] sm:h-36">
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          className="pointer-events-none absolute -right-3 -top-3 h-36 w-36 text-accent sm:h-44 sm:w-44"
          fill="none"
          stroke="currentColor"
          strokeWidth="28"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M26 40H150M150 40V174M150 40L40 150" />
        </svg>
        <div className="absolute left-4 top-4 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-white/55 sm:left-6 sm:top-5">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {label}
        </div>
      </div>

      <div className="px-4 pb-5 sm:px-6 sm:pb-6">
        <div className="flex items-start justify-between gap-3">
          <div className="relative z-10 -mt-11 shrink-0 rounded-full bg-bg-surface p-1.5 sm:-mt-14">
            <UserAvatar
              name={name}
              url={avatarUrl}
              eager={eager}
              className="h-20 w-20 text-2xl sm:h-28 sm:w-28 sm:text-3xl"
            />
          </div>
          {actions && <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 pt-3">{actions}</div>}
        </div>

        <div className="mt-3 min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="max-w-full break-words font-display text-2xl font-bold tracking-tight text-text sm:text-3xl">
              {name}
            </h1>
            <VerifiedBadge category={verifiedCategory} className="[&>svg]:h-5 [&>svg]:w-5" />
            <RankBadge rank={rankCode} className="h-6 w-6" />
          </div>
          {subtitle && <div className="mt-1 min-w-0 break-words text-sm text-text-faint">{subtitle}</div>}
          {bio !== undefined && (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-text">
              {bio?.trim() || "ยังไม่ได้เพิ่มคำแนะนำตัว"}
            </p>
          )}
          {followers !== undefined && (
            <p className="mt-4 text-sm text-text-muted">
              <span className="font-semibold tabular-nums text-text">{followers.toLocaleString()}</span> ผู้ติดตาม
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
