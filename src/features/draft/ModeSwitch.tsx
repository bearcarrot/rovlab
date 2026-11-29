import { cn } from "@/lib/utils";
import { t } from "@/i18n";

// Draft mode switch: Rank (แรงค์) ↔ Competitive (การแข่งขัน). One segmented control instead of a second row of pill chips,
// so it is not confused with the page tabs above it. Switching starts a clean draft (the caller confirms when unsaved).
export function ModeSwitch({ rank, onChange }: { rank: boolean; onChange: (rank: boolean) => void }) {
  const options = [
    { value: true, label: t("แรงค์") },
    { value: false, label: t("การแข่งขัน") },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div role="group" aria-label={t("โหมดการดราฟต์")} className="inline-flex rounded-lg border border-border bg-bg-surface p-0.5">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={rank === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-9 rounded-md px-4 text-sm font-medium transition-colors",
              rank === o.value ? "bg-accent text-accent-fg" : "text-text-muted hover:text-text"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      <span className="text-xs text-text-faint">{t("สลับโหมดจะเริ่ม Draft ใหม่")}</span>
    </div>
  );
}
