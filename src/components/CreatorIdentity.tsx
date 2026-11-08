import { Link } from "react-router-dom";
import { UserAvatar } from "@/components/UserAvatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { RankBadge } from "@/components/RankBadge";

export interface CreatorIdentityProps {
  userId?: string | null;
  handle?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  verifiedCategory?: string | null;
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
  verifiedRank,
  rankCode,
  compact = false,
  className = "",
}: CreatorIdentityProps) {
  const displayName = name?.trim() || (handle ? `@${handle}` : "ผู้เล่นนิรนาม");
  const profilePath = handle ? `/u/${handle}` : userId ? `/players/${userId}` : null;
  const rank = verifiedRank || rankCode || null;
  const avatar = <UserAvatar name={displayName} url={avatarUrl} className={compact ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm"} />;

  return (
    <div className={`flex min-w-0 items-center gap-2 ${className}`}>
      {profilePath ? (
        <Link to={profilePath} aria-label={`ดูโปรไฟล์ ${displayName}`} className="shrink-0 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          {avatar}
        </Link>
      ) : avatar}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5">
          {profilePath ? (
            <Link to={profilePath} className="truncate font-medium text-text hover:text-accent hover:underline">
              {displayName}
            </Link>
          ) : (
            <span className="truncate font-medium text-text">{displayName}</span>
          )}
          <VerifiedBadge category={verifiedCategory} />
          <RankBadge rank={rank} className={compact ? "h-4 w-4" : "h-5 w-5"} />
        </div>
        {handle && name?.trim() && <p className="truncate text-[11px] text-text-faint">@{handle}</p>}
      </div>
    </div>
  );
}
