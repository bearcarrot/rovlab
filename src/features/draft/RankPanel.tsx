import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { RANK_BANS, type RankTurn } from "./rank";
import type { TeamKey } from "./series";

// Rank (แรงค์) status: First Pick selector, shared ban counter and the current pick turn. Display only; the turn comes from rank.ts.
export function RankPanel({
  turn,
  firstPick,
  onFirstPick,
  teamLabel,
  onNew,
  children,
}: {
  turn: RankTurn | null;
  firstPick: TeamKey;
  onFirstPick: (team: TeamKey) => void;
  teamLabel: Record<TeamKey, string>;
  onNew: () => void;
  /** The shared ban row. */
  children?: ReactNode;
}) {
  return (
    <section className="space-y-2 rounded-card border border-border bg-bg-surface p-3" aria-label="โหมดแรงค์">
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
        {turn === null ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-accent">ดราฟต์เสร็จสมบูรณ์</p>
            <button type="button" onClick={onNew} className="rounded-lg border border-border px-3 py-1.5 text-text-muted hover:text-text">
              เริ่มดราฟต์ใหม่
            </button>
          </div>
        ) : turn.kind === "ban" ? (
          <p className="font-medium">
            แบนฮีโร่ {turn.made}/{RANK_BANS} ตัว
            <span className="text-text-muted"> · ทั้งสองทีมแบนรวมกัน {RANK_BANS} ตัว</span>
          </p>
        ) : (
          <p className="font-medium">
            {teamLabel[turn.team]} ({turn.side === "first" ? "First Pick" : "Second Pick"}) กำลังเลือกฮีโร่
            <span className="text-text-muted"> · เหลืออีก {turn.left} ตัว</span>
          </p>
        )}
      </div>

      {children}
    </section>
  );
}
