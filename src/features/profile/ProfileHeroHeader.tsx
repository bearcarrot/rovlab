import type { ReactNode } from "react";
import { Camera } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { VerifiedRankBadge } from "@/components/VerifiedRankBadge";
import { SupporterBadge } from "@/components/SupporterBadge";
import { t } from "@/i18n";
import { ProfileCover } from "@/features/profile/ProfileCover";

type ProfileHeroHeaderProps = {
  name: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  verifiedCategory?: string | null;
  verifiedRank?: string | null;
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
  coverAction?: () => void;
  coverProcessing?: boolean;
};

// Shared profile card used by the public profile (/players/:id) and the edit page (/profile).
export function ProfileHeroHeader({
  name,
  avatarUrl,
  coverUrl,
  verifiedCategory,
  verifiedRank,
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
  coverAction,
  coverProcessing = false,
}: ProfileHeroHeaderProps) {
  return (
    <section className="relative z-0 isolate rounded-3xl border border-border bg-bg-surface shadow-[0_12px_32px_rgba(0,0,0,0.14)]">
      {coverAction ? (
        <button
          type="button"
          onClick={coverAction}
          disabled={coverProcessing}
          aria-label={t("เปลี่ยนภาพปก")}
          title={t("เปลี่ยนภาพปก")}
          className="group relative block w-full overflow-hidden rounded-t-3xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent disabled:cursor-wait"
        >
          <ProfileCover imageUrl={coverUrl} rankCode={rankCode} label={label} processing={coverProcessing} />
          {!coverProcessing && (
            <span className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/60 px-2.5 py-1.5 text-[11px] font-medium text-white opacity-100 backdrop-blur-sm transition-colors group-hover:bg-black/75 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100">
              <Camera className="h-3.5 w-3.5" /> {t("เปลี่ยนภาพปก")}
            </span>
          )}
        </button>
      ) : (
        <ProfileCover imageUrl={coverUrl} rankCode={rankCode} label={label} processing={coverProcessing} />
      )}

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
            {verifiedRank && <VerifiedRankBadge className="[&>svg]:h-5 [&>svg]:w-5" />}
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
