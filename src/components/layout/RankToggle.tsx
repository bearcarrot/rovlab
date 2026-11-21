import { useEffect } from "react";
import { setRank, useRank, RANK_LABEL, type RankBucket, useProSource, useProSourceLabel, setProSource, getRankLabel } from "@/lib/rank";
import { getProSources } from "@/services/proSources";
import { useProSourcesVersion } from "@/lib/proSourcesStore";
import { DEFAULT_PRO_SOURCE_KEY } from "@/features/proStats/sourceKey";
import { useAsync } from "@/hooks/useAsync";
import { cn } from "@/lib/utils";

const OPTIONS: { value: RankBucket; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "high", label: "Commander+" },
  { value: "pro", label: "Pro" },
];

export function RankToggle({ className }: { className?: string }) {
  const rank = useRank();
  const proSource = useProSource();
  const proSourceLabel = useProSourceLabel();
  const sourceRevision = useProSourcesVersion();
  const sourcesQ = useAsync(() => rank === "pro" ? getProSources() : Promise.resolve([]), [rank, sourceRevision]);
  const sources = sourcesQ.status === "success" ? sourcesQ.data : [];

  useEffect(() => {
    if (rank !== "pro" || sources.length === 0) return;
    const selected = sources.find((source) => source.sourceKey === proSource);
    const fallback = selected ?? sources.find((source) => source.sourceKey === DEFAULT_PRO_SOURCE_KEY) ?? sources[0];
    if (fallback) setProSource(fallback.sourceKey, fallback.displayName);
  }, [rank, sources, proSource, proSourceLabel]);

  return (
    <div className={cn("flex shrink-0 flex-wrap items-center gap-1.5", className)}>
      <div role="group" aria-label="ช่วงแรงก์ของสถิติ" className="flex rounded-lg border border-border bg-bg-surface p-0.5 text-xs">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setRank(option.value)}
            aria-pressed={rank === option.value}
            title={option.value === "pro" ? getRankLabel("pro") : RANK_LABEL[option.value]}
            className={cn("rounded-md px-2.5 py-1 font-medium transition-colors", rank === option.value ? "bg-accent text-accent-fg" : "text-text-muted hover:text-text")}
          >
            {option.label}
          </button>
        ))}
      </div>
      {rank === "pro" && (
        <select
          aria-label="รายการแข่งขันของสถิติ Pro"
          value={sources.some((source) => source.sourceKey === proSource) ? proSource : ""}
          onChange={(event) => {
            const source = sources.find((item) => item.sourceKey === event.target.value);
            if (source) setProSource(source.sourceKey, source.displayName);
          }}
          disabled={sourcesQ.status !== "success" || sources.length === 0}
          className="h-8 max-w-32 truncate rounded-lg sm:max-w-48 border border-border bg-bg-surface px-2 text-xs text-text disabled:opacity-60"
        >
          {sourcesQ.status === "loading" && <option value="">กำลังโหลดรายการ...</option>}
          {sourcesQ.status === "error" && <option value="">โหลดรายการไม่สำเร็จ</option>}
          {sources.map((source) => <option key={source.sourceKey} value={source.sourceKey}>{source.displayName}</option>)}
        </select>
      )}
    </div>
  );
}
