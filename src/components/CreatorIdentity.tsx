import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SupporterBadge } from "@/components/SupporterBadge";
import { RankBadge } from "@/components/RankBadge";
import { profilePathForHandle } from "@/lib/profileUrl";
import { t } from "@/i18n";

export interface CreatorIdentityProps {
  userId?: string | null;
  handle?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  verifiedCategory?: string | null;
  isSupporter?: boolean;
  verifiedRank?: string | null;
  rankCode?: string | null;
  compact?: boolean;
  className?: string;
}

/** Shared, fully linked creator identity for Community cards, details and discussions. */
export function CreatorIdentity({
  userId,
  handle,
  name,
  avatarUrl,
  verifiedCategory,
  isSupporter = false,
  verifiedRank,
  rankCode,
  compact = false,
  className = "",
}: CreatorIdentityProps) {
  const displayName = name?.trim() || t("ผู้เล่นนิรนาม");
  const profilePath = profilePathForHandle(handle) ?? (userId ? `/players/${userId}` : null);
  const rank = verifiedRank || rankCode || null;
  const avatar = (
    <UserAvatar
      name={displayName}
      url={avatarUrl}
      className={compact ? "h-7 w-7 text-[10px]" : "h-8 w-8 text-xs"}
    />
  );

  return (
    <div className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      {profilePath ? (
        <Link to={profilePath} aria-label={t("ดูโปรไฟล์ {displayName}", { displayName })} className="shrink-0 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          {avatar}
        </Link>
      ) : avatar}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5">
          {profilePath ? (
            <Link
              to={profilePath}
              className={`truncate font-medium text-accent hover:underline ${compact ? "text-[11px]" : "text-xs"}`}
            >
              {displayName}
            </Link>
          ) : (
            <span className={`truncate font-medium text-accent ${compact ? "text-[11px]" : "text-xs"}`}>
              {displayName}
            </span>
          )}
          <VerifiedBadge category={verifiedCategory} />
          {isSupporter && <SupporterBadge />}
          <RankBadge rank={rank} className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
        </div>
      </div>
    </div>
  );
}
