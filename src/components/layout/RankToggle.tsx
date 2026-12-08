import { useEffect } from "react";
import { setRank, useRank, type RankBucket, setProSource, getRankLabel } from "@/lib/rank";
import { getProSources } from "@/services/proSources";
import { useProSourcesVersion } from "@/lib/proSourcesStore";
import { useAsync } from "@/hooks/useAsync";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { t } from "@/i18n";

const OPTIONS: { value: RankBucket; label: string }[] = [
  { value: "all", label: "ทั้งหมด" },
  { value: "high", label: "Commander+" },
  { value: "pro", label: "Pro" },
];

// Radix returns focus to the trigger after a pick, and the shared Select paints its gold border/ring on :focus,
// so the frame stayed until the next click elsewhere. Here the frame follows :focus-visible only: keyboard users
// keep the indicator, touch/mouse picks do not leave one behind. Other Selects keep their behavior.
const FOCUS_ON_KEYBOARD_ONLY =
  "focus:border-border focus:ring-0 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/20";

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
        aria-label={t("ช่วงแรงก์ของสถิติ")}
        value={rank}
        onChange={(event) => setRank(event.target.value as RankBucket)}
        title={getRankLabel(rank)}
        className={cn("h-9 w-auto min-w-[7.25rem] max-w-[10rem] px-2.5 text-xs sm:min-w-[8.5rem]", FOCUS_ON_KEYBOARD_ONLY)}
      >
        {OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {t(option.label)}
          </option>
        ))}
      </Select>
    </div>
  );
}
