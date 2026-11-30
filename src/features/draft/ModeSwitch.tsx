import { SegmentedControl } from "@/components/ui/segmented-control";
import { t } from "@/i18n";

// Draft mode switch: Rank (แรงค์) ↔ Competitive (การแข่งขัน). One segmented control instead of a second row of pill chips,
// so it is not confused with the page tabs above it. Switching starts a clean draft (the caller confirms when unsaved).
export function ModeSwitch({ rank, onChange }: { rank: boolean; onChange: (rank: boolean) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <SegmentedControl
        label={t("โหมดการดราฟต์")}
        value={rank}
        options={[
          { value: true, label: t("แรงค์") },
          { value: false, label: t("การแข่งขัน") },
        ]}
        onChange={onChange}
      />
      <span className="text-xs text-text-faint">{t("สลับโหมดจะเริ่ม Draft ใหม่")}</span>
    </div>
  );
}
