import { cn } from "@/lib/utils";
import type { TeamKey } from "./series";
import { t as tr } from "@/i18n";

/** First Pick is a draft-side setting, kept visually separate from the Ban controls. */
export function FirstPickPanel({
  firstPick,
  onChange,
  teamLabel,
}: {
  firstPick: TeamKey;
  onChange: (team: TeamKey) => void;
  teamLabel: Record<TeamKey, string>;
}) {
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-card border border-border bg-bg-surface p-3" aria-label={tr("ตั้งค่า First Pick")}>
      <span className="text-xs font-medium text-text-faint">First Pick:</span>
      {(["mine", "enemy"] as const).map((team) => (
        <button
          key={team}
          type="button"
          aria-pressed={firstPick === team}
          onClick={() => onChange(team)}
          className={cn(
            "min-h-8 rounded-md border px-3 py-1 text-xs",
            firstPick === team ? "border-accent bg-accent/10 text-text" : "border-border text-text-muted hover:text-text"
          )}
        >
          {teamLabel[team]}
        </button>
      ))}
    </section>
  );
}
