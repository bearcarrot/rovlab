import { BadgeCheck } from "lucide-react";

/** Compact, reusable indicator shown only for an active admin-approved Verified Rank. */
export function VerifiedRankBadge({ className = "" }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="ยืนยันแรงก์แล้ว"
      title="ยืนยันแรงก์แล้ว"
      className={`inline-flex shrink-0 items-center align-middle text-win ${className}`}
    >
      <BadgeCheck className="h-4 w-4" aria-hidden />
    </span>
  );
}
