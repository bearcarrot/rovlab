import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { listRankAssets, type RankAsset } from "@/services/rankAssets";

export function VerifiedRankBadge({ rank, className = "" }: { rank?: string | null; className?: string }) {
  const [asset, setAsset] = useState<RankAsset | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!rank) { setAsset(null); return; }
    void listRankAssets({ includeInactive: true }).then((rows) => { if (alive) setAsset(rows.find((row) => row.rankCode === rank) ?? null); }).catch(() => {
      if (alive) setAsset(null);
    });
    return () => { alive = false; };
  }, [rank]);
  useEffect(() => setImageFailed(false), [asset?.imageUrl]);

  if (!rank) return null;
  const label = asset?.name ?? rank;
  const aria = `RoV LAB Verified Rank · ${label}`;
  return (
    <span role="img" aria-label={aria} title={aria} className={`inline-flex shrink-0 items-center align-middle ${className}`}>
      {asset?.imageUrl ? (
        <img src={asset.imageUrl} alt="" loading="lazy" className="h-5 w-5 object-contain" />
      ) : (
        <ShieldCheck className="h-4 w-4 text-[#E8A33D]" aria-hidden />
      )}
    </span>
  );
}
