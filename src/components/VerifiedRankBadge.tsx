import { RankBadge } from "@/components/RankBadge";

// Backwards-compatible alias for verified-only surfaces.
export function VerifiedRankBadge({ rank, className = "" }: { rank?: string | null; className?: string }) {
  return <RankBadge rank={rank} className={`h-5 w-5 ${className}`} />;
}
