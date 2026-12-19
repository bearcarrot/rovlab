import { useEffect, useState } from "react";
import { getCachedRankAsset, listRankAssets, type RankAsset } from "@/services/rankAssets";
import { t } from "@/i18n";

/** Shared rank renderer for profile and Community. Rank metadata is deduplicated by rankAssets cache. */
export function RankBadge({ rank, className = "h-5 w-5", showName = false, priority = false }: {
  rank?: string | null;
  className?: string;
  showName?: boolean;
  priority?: boolean;
}) {
  const [asset, setAsset] = useState<RankAsset | null>(() => rank ? getCachedRankAsset(rank) : null);
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const currentAsset = asset?.rankCode === rank ? asset : (rank ? getCachedRankAsset(rank) : null);

  useEffect(() => {
    let alive = true;
    if (!rank) { setAsset(null); return; }
    const cached = getCachedRankAsset(rank);
    if (cached) setAsset(cached);
    void listRankAssets().then((rows) => {
      if (alive) setAsset(rows.find((row) => row.rankCode === rank) ?? null);
    }).catch(() => { if (alive) setAsset(null); });
    return () => { alive = false; };
  }, [rank]);

  if (!rank) return null;

  const label = currentAsset?.name ?? rank.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
  const imageUrl = currentAsset?.imageUrl;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 align-middle" role="img" aria-label={t("แรงค์ {label}", { label })} title={label}>
      {imageUrl && failedImageUrl !== imageUrl ? (
        <img src={imageUrl} alt="" loading={priority ? "eager" : "lazy"} decoding={priority ? "sync" : "async"} onError={() => setFailedImageUrl(imageUrl)} className={`shrink-0 object-contain ${className}`} />
      ) : (
        <span aria-hidden="true" className={`inline-block shrink-0 ${className}`} />
      )}
      {showName && <span className="text-xs text-text-muted">{label}</span>}
    </span>
  );
}
