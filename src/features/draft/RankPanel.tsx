import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { RANK_BANS, RANK_PICK_ORDER, type RankTurn } from "./rank";
import type { TeamKey } from "./series";

// Rank (แรงค์) status: shared ban counter, current pick turn and the 1-2-2-2-2-1 order. Display only; the turn comes from rank.ts.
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
  const second: TeamKey = firstPick === "mine" ? "enemy" : "mine";
  // steps before `current` are done; in the ban phase none are; a finished draft has all done
  const current = turn === null ? RANK_PICK_ORDER.length : turn.kind === "pick" ? turn.step : -1;
  return (
    <div className="space-y-2 rounded-card border border-border bg-bg-surface p-3" aria-label="โหมดแรงค์">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-faint" role="group" aria-label="First Pick">
        <span>First Pick:</span>
        {(["mine", "enemy"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={firstPick === t}
            onClick={() => onFirstPick(t)}
            className={cn(
              "rounded-md border px-2 py-1",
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
            <span className="text-text-muted"> · เลือกฮีโร่ที่จะแบนได้ทุกตัว ไม่สลับทีม</span>
          </p>
        ) : (
          <p className="font-medium">
            {teamLabel[turn.team]} กำลังเลือกฮีโร่
            <span className="text-text-muted"> · เหลืออีก {turn.left} ตัว</span>
          </p>
        )}
      </div>

      {children}

      <ol className="flex flex-wrap gap-1.5" aria-label="ลำดับเลือกฮีโร่ 1-2-2-2-2-1">
        {RANK_PICK_ORDER.map((n, i) => {
          const team = i % 2 === 0 ? firstPick : second;
          const state = i < current ? "done" : i === current ? "now" : "next";
          return (
            <li
              key={i}
              aria-current={state === "now" ? "step" : undefined}
              className={cn(
                "rounded-md border px-2 py-1 text-xs",
                state === "now" && "border-accent bg-accent font-semibold text-accent-fg",
                state === "done" && "border-accent/40 bg-accent/10 text-text-muted",
                state === "next" && "border-border text-text-muted"
              )}
            >
              {teamLabel[team]} ×{n}
              {state === "done" && <span className="sr-only"> (เสร็จแล้ว)</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
