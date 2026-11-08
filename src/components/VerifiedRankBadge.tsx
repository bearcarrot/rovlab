import { ShieldCheck } from "lucide-react";

const LABELS: Record<string, string> = {
  supreme: "Supreme",
  immortal: "Immortal",
  glorious_ruler: "Glorious Ruler",
};

// RoV LAB Verified Rank is separate from Verified Creator.
// The value is supplied only by the active-rank fields/RPCs; expired ranks are returned as null.
export function VerifiedRankBadge({ rank, className = "" }: { rank?: string | null; className?: string }) {
  const label = rank ? LABELS[rank] : null;
  if (!label) return null;
  const aria = `RoV LAB Verified Rank · ${label}`;
  return (
    <span role="img" aria-label={aria} title={aria} className={`inline-flex shrink-0 align-middle ${className}`}>
      <ShieldCheck className="h-4 w-4 text-[#E8A33D]" aria-hidden />
    </span>
  );
}
