import { useEffect } from "react";
import { setRank, useRank, RANK_LABEL, type RankBucket, setProSource, getRankLabel } from "@/lib/rank";
import { getProSources } from "@/services/proSources";
import { useProSourcesVersion } from "@/lib/proSourcesStore";
import { useAsync } from "@/hooks/useAsync";
import { cn } from "@/lib/utils";

const OPTIONS: { value: RankBucket; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "high", label: "Commander+" },
  { value: "pro", label: "Pro" },
];

export function RankToggle({ className }: { className?: string }) {
  const rank = useRank();
  const sourceRevision = useProSourcesVersion();
  const sourcesQ = useAsync(() => rank === "pro" ? getProSources() : Promise.resolve([]), [rank, sourceRevision]);
  const sources = sourcesQ.status === "success" ? sourcesQ.data : [];

  // สถิติ Pro ใช้รายการแข่งขันล่าสุดเสมอ (getProSources เรียงใหม่สุดก่อน) ไม่มี dropdown ให้เลือกแล้ว
  useEffect(() => {
    if (rank !== "pro" || sources.length === 0) return;
    const latest = sources[0];
    setProSource(latest.sourceKey, latest.displayName);
  }, [rank, sources]);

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
    </div>
  );
}
