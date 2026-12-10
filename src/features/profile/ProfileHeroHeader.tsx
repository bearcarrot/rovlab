import type { ReactNode } from "react";
import { RankBadge } from "@/components/RankBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SupporterBadge } from "@/components/SupporterBadge";
import { t } from "@/i18n";

type ProfileHeroHeaderProps = {
  name: string;
  avatarUrl?: string | null;
  verifiedCategory?: string | null;
  isSupporter?: boolean;
  rankCode?: string | null;
  label?: string;
  subtitle?: ReactNode;
  /** undefined = hide the bio block; empty/blank = show the placeholder. */
  bio?: string | null;
  /** undefined = hide the stat (e.g. count not loaded yet). */
  followers?: number;
  actions?: ReactNode;
  eager?: boolean;
  avatarAction?: () => void;
  avatarActionLabel?: string;
};

// Shared profile card used by the public profile (/players/:id) and the edit page (/profile).
export function ProfileHeroHeader({
  name,
  avatarUrl,
  verifiedCategory,
  isSupporter = false,
  rankCode,
  label = "ROV LAB / PLAYER",
  subtitle,
  bio,
  followers,
  actions,
  eager = false,
  avatarAction,
  avatarActionLabel = "เปลี่ยนรูปโปรไฟล์",
}: ProfileHeroHeaderProps) {
  return (
    <section className="relative z-0 isolate rounded-3xl border border-border bg-bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.14)]">
      <div className="relative h-28 overflow-hidden rounded-t-3xl bg-[radial-gradient(ellipse_at_85%_15%,rgba(232,163,61,0.24),transparent_48%),linear-gradient(120deg,#17191f,#22252d_55%,#17191f)] sm:h-36">
        {/* Keep the decorative rings identical with or without a rank. The badge is only an overlay. */}
        <div className="pointer-events-none absolute -right-8 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full border border-accent/15" />
        <div className="absolute -right-2 top-1/2 flex h-36 w-36 -translate-y-1/2 items-center justify-center rounded-full border border-accent/10">
          {rankCode && (
            <RankBadge
              rank={rankCode}
              className="h-24 w-24 drop-shadow-[0_6px_16px_rgba(0,0,0,0.5)]"
            />
          )}
        </div>
        <div className="absolute left-4 top-4 flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-white/55 sm:left-6 sm:top-5">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {label}
        </div>
      </div>

      <div className="px-4 pb-5 sm:px-6 sm:pb-6">
        <div className="relative flex items-start justify-between gap-3">
          <div className="relative -mt-11 shrink-0 rounded-full bg-bg-surface p-1.5 sm:-mt-14">
            {avatarAction ? (
              <button
                type="button"
                onClick={avatarAction}
                aria-label={avatarActionLabel}
                title={avatarActionLabel === t("เปลี่ยนรูปโปรไฟล์") ? t("กดเพื่อเปลี่ยนรูปโปรไฟล์") : t("กดเพื่อดูรูปโปรไฟล์ขนาดใหญ่")}
                className="block rounded-full transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface"
              >
                <UserAvatar
                  name={name}
                  url={avatarUrl}
                  eager={eager}
                  className="h-20 w-20 text-2xl sm:h-28 sm:w-28 sm:text-3xl"
                />
              </button>
            ) : (
              <UserAvatar
                name={name}
                url={avatarUrl}
                eager={eager}
                className="h-20 w-20 text-2xl sm:h-28 sm:w-28 sm:text-3xl"
              />
            )}
          </div>
          {actions && <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 pt-3">{actions}</div>}
        </div>

        <div className="mt-3 min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="max-w-full break-words font-display text-2xl font-bold tracking-tight text-text sm:text-3xl">
              {name}
            </h1>
            <VerifiedBadge category={verifiedCategory} className="[&>svg]:h-5 [&>svg]:w-5" />
            {isSupporter && <SupporterBadge size="lg" />}
          </div>
          {subtitle && <div className="mt-1 min-w-0 break-words text-sm text-text-faint">{subtitle}</div>}
          {bio !== undefined && (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-text">
              {bio?.trim() || t("ยังไม่ได้เพิ่มคำแนะนำตัว")}
            </p>
          )}
          {followers !== undefined && (
            <p className="mt-4 text-sm text-text-muted">
              <span className="font-semibold tabular-nums text-text">{followers.toLocaleString()}</span> {" "}{t("ผู้ติดตาม")}</p>
          )}
        </div>
      </div>
    </section>
  );
}
