import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { getCachedRankAsset, listRankAssets, type RankAsset } from "@/services/rankAssets";
import { t } from "@/i18n";

/** Shared rank renderer for profile and Community. Rank metadata is deduplicated by rankAssets cache. */
export function RankBadge({ rank, className = "h-5 w-5", showName = false }: {
  rank?: string | null;
  className?: string;
  showName?: boolean;
}) {
  const [asset, setAsset] = useState<RankAsset | null>(() => rank ? getCachedRankAsset(rank) : null);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!rank) { setAsset(null); return; }
    void listRankAssets().then((rows) => {
      if (alive) setAsset(rows.find((row) => row.rankCode === rank) ?? null);
    }).catch(() => { if (alive) setAsset(null); });
    return () => { alive = false; };
  }, [rank]);

  useEffect(() => setImageFailed(false), [asset?.imageUrl]);
  if (!rank) return null;

  const label = asset?.name ?? rank;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 align-middle ${showName ? "" : ""}`} role="img" aria-label={t("แรงค์ {label}", { label })} title={label}>
      {asset?.imageUrl && !imageFailed ? (
        <img src={asset.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} className={`object-contain ${className}`} />
      ) : (
        <ShieldCheck className={`text-accent ${className}`} aria-hidden />
      )}
      {showName && <span className="text-xs text-text-muted">{label}</span>}
    </span>
  );
}
