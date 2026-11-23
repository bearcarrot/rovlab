import { useEffect } from "react";
import { setRank, useRank, RANK_LABEL, type RankBucket, setProSource, getRankLabel } from "@/lib/rank";
import { getProSources } from "@/services/proSources";
import { useProSourcesVersion } from "@/lib/proSourcesStore";
import { useAsync } from "@/hooks/useAsync";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";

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
    <div className={cn("flex min-w-0 shrink-0 items-center", className)}>
      <Select
        aria-label="ช่วงแรงก์ของสถิติ"
        value={rank}
        onChange={(event) => setRank(event.target.value as RankBucket)}
        title={rank === "pro" ? getRankLabel("pro") : RANK_LABEL[rank]}
        className="h-9 w-auto min-w-[7.25rem] max-w-[10rem] px-2.5 text-xs sm:min-w-[8.5rem]"
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}
