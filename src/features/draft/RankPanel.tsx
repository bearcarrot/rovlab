import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { RANK_BANS, RANK_PICK_ORDER, type RankTurn } from "./rank";
import type { TeamKey } from "./series";

const SHORT: Record<TeamKey, string> = { mine: "เรา", enemy: "ศัตรู" };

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

      {/* Progress only (not tappable): dot = your team, square = enemy team, check = done. Team is also in the text. */}
      <ol className="flex flex-wrap gap-1" aria-label="ลำดับเลือกฮีโร่ 1-2-2-2-2-1">
        {RANK_PICK_ORDER.map((n, i) => {
          const team = i % 2 === 0 ? firstPick : second;
          const state = i < current ? "done" : i === current ? "now" : "next";
          return (
            <li
              key={i}
              aria-current={state === "now" ? "step" : undefined}
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs",
                state === "now" && "bg-accent font-semibold text-accent-fg",
                state === "done" && "bg-accent/10 text-text-muted",
                state === "next" && "text-text-faint"
              )}
            >
              <span aria-hidden className={cn("h-2 w-2 shrink-0 bg-current", team === "mine" ? "rounded-full" : "rounded-[2px]")} />
              <span aria-hidden>
                {SHORT[team]} ×{n}
              </span>
              {state === "done" && <Check aria-hidden className="h-3 w-3" />}
              <span className="sr-only">
                {teamLabel[team]} {n} ตัว{state === "done" ? " (เสร็จแล้ว)" : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
