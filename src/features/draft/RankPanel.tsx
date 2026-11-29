import { cn } from "@/lib/utils";
import { RANK_BANS, RANK_BANS_PER_TEAM, type RankTurn } from "./rank";
import type { TeamKey } from "./series";
import { t as tr } from "@/i18n";

// Rank (แรงค์) status: First Pick selector and the current ban / pick turn. Display only; the turn comes from rank.ts.
// Bans are shown in each team's own ban row (5 per team), not here.
export function RankPanel({
  turn,
  firstPick,
  onFirstPick,
  teamLabel,
  onNew,
  madeBans,
  banEnabled,
  onBanEnabledChange,
}: {
  turn: RankTurn | null;
  firstPick: TeamKey;
  onFirstPick: (team: TeamKey) => void;
  teamLabel: Record<TeamKey, string>;
  onNew: () => void;
  madeBans: number;
  banEnabled: boolean;
  onBanEnabledChange: (enabled: boolean) => void;
}) {
  const showBanControl = turn?.kind === "ban" && madeBans < RANK_BANS;

  return (
    <section className="space-y-2 rounded-card border border-border bg-bg-surface p-3" aria-label={tr("โหมดแรงค์")}>
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-faint" role="group" aria-label="First Pick">
        <span>First Pick:</span>
        {(["mine", "enemy"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={firstPick === t}
            onClick={() => onFirstPick(t)}
            className={cn(
              "min-h-8 rounded-md border px-2.5 py-1",
              firstPick === t ? "border-accent bg-accent/10 text-text" : "border-border text-text-muted hover:text-text"
            )}
          >
            {teamLabel[t]}
          </button>
        ))}
      </div>

      <div aria-live="polite" className="text-sm">
        {showBanControl ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={banEnabled}
              aria-label={tr("เปิดช่วงแบน")}
              onClick={() => onBanEnabledChange(!banEnabled)}
              className={cn(
                "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface",
                banEnabled ? "border-accent bg-accent" : "border-border bg-bg-hover"
              )}
            >
              <span
                className={cn(
                  "pointer-events-none block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform",
                  banEnabled ? "translate-x-[18px]" : "translate-x-[3px]"
                )}
              />
            </button>
            <p className="font-medium">
              {banEnabled ? (
                <>
                  {tr("แบนฮีโร่")}{" "}{madeBans}/{RANK_BANS} {" "}{tr("ตัว")}<span className="text-text-muted"> {" "}{tr("· ทีมละ")}{" "}{RANK_BANS_PER_TEAM} {" "}{tr("ตัว แบนฝั่งไหนก่อนก็ได้")}</span>
                </>
              ) : (
                tr("ข้ามช่วงแบน")
              )}
            </p>
          </div>
        ) : turn === null ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-accent">{tr("ดราฟต์เสร็จสมบูรณ์")}</p>
            <button type="button" onClick={onNew} className="rounded-lg border border-border px-3 py-1.5 text-text-muted hover:text-text">
              {tr("เริ่มดราฟต์ใหม่")}</button>
          </div>
        ) : turn?.kind === "pick" ? (
          <p className="font-medium">
            {teamLabel[turn.team]} ({turn.side === "first" ? "First Pick" : "Second Pick"}{tr(") กำลังเลือกฮีโร่")}<span className="text-text-muted"> {" "}{tr("· เหลืออีก {left} ตัว", { left: turn.left })}</span>
          </p>
        ) : (
          <p className="font-medium text-text-muted">{tr("กำลังจัดการช่วงแบน")}</p>
        )}
      </div>
    </section>
  );
}
