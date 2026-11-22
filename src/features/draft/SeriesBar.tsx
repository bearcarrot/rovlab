import { useMemo } from "react";
import { Redo2, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { confirmDialog } from "@/features/community/confirm";
import { Switch } from "@/features/community/Switch";
import type { DraftSessionApi } from "./useDraftSession";
import { droppedGameCount, findRestrictionConflicts, isGameEmpty, type SeriesFormat } from "./series";

export const FORMAT_LABEL: Record<SeriesFormat, string> = { single: "Single Game", bo3: "BO3", bo5: "BO5", bo7: "BO7" };

const iconBtn =
  "flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-text-muted hover:text-text disabled:opacity-40";

// Compact series controls placed above the existing two-team layout (format, Global BP, game tabs, undo/reset).
// rank = Rank mode: always one game, so the format picker is hidden; undo / redo / reset stay.
export function SeriesBar({ ds, heroName, rank = false }: { ds: DraftSessionApi; heroName: (slug: string) => string; rank?: boolean }) {
  const { series, gameNumber } = ds;
  const isSeries = series.format !== "single";
  const conflicts = useMemo(() => findRestrictionConflicts(series), [series]);

  async function onFormat(next: SeriesFormat) {
    const dropped = droppedGameCount(series, next);
    if (
      dropped > 0 &&
      !(await confirmDialog({
        title: `เปลี่ยนเป็น ${FORMAT_LABEL[next]}?`,
        message: `Draft ของ ${dropped} เกมที่เกินจำนวนจะถูกลบ (ย้อนกลับได้ด้วยปุ่มเลิกทำ)`,
        confirmLabel: "เปลี่ยนรูปแบบ",
        danger: true,
      }))
    )
      return;
    ds.setFormat(next);
  }

  async function onResetSeries() {
    const ok = await confirmDialog({
      title: "รีเซ็ตทุกเกมในซีรีส์นี้?",
      message: "Pick และ Ban ของทุกเกมจะถูกล้าง (ย้อนกลับได้ด้วยปุ่มเลิกทำ)",
      confirmLabel: "รีเซ็ตทั้งหมด",
      danger: true,
    });
    if (ok) ds.resetSeries();
  }

  return (
    <section className="space-y-2" aria-label="ตั้งค่าซีรีส์">
      <div className="flex flex-wrap items-center gap-2">
        {!rank && (
          <div className="min-w-0 flex-1">
            <span className="sr-only" id="draft-format-label">รูปแบบการแข่งขัน</span>
            <div
              role="group"
              aria-labelledby="draft-format-label"
              className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-bg-surface p-1"
            >
              {(Object.keys(FORMAT_LABEL) as SeriesFormat[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={series.format === f}
                  onClick={() => void onFormat(f)}
                  className={cn(
                    "min-h-10 min-w-0 rounded-lg px-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm",
                    series.format === f
                      ? "bg-accent text-accent-fg shadow-sm"
                      : "text-text-muted hover:bg-bg-raised hover:text-text"
                  )}
                >
                  {FORMAT_LABEL[f]}
                </button>
              ))}
            </div>
          </div>
        )}

        {isSeries && (
          <span className="rounded-lg border border-border px-2.5 py-1.5">
            <Switch checked={series.globalBanPick} onChange={(on) => ds.setGlobal(on)} label="Global BP" />
          </span>
        )}


        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" className={iconBtn} disabled={!ds.canUndo} onClick={ds.undo} aria-label="เลิกทำ">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={iconBtn} disabled={!ds.canRedo} onClick={ds.redo} aria-label="ทำซ้ำ">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={iconBtn} onClick={ds.resetGame}>
            <RotateCcw className="h-3.5 w-3.5" />
            {isSeries ? "รีเซ็ตเกมนี้" : "รีเซ็ต"}
          </button>
          {isSeries && (
            <button type="button" className={cn(iconBtn, "hover:text-loss")} onClick={() => void onResetSeries()}>
              <Trash2 className="h-3.5 w-3.5" />
              รีเซ็ตทั้งหมด
            </button>
          )}
        </div>
      </div>

      {isSeries && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="เกมในซีรีส์">
          {series.games.map((g) => (
            <button
              key={g.gameNumber}
              type="button"
              role="tab"
              aria-selected={g.gameNumber === gameNumber}
              onClick={() => ds.setGame(g.gameNumber)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm",
                g.gameNumber === gameNumber ? "border-accent bg-accent text-accent-fg" : "border-border text-text-muted hover:text-text"
              )}
            >
              Game {g.gameNumber}
              {!isGameEmpty(g) && g.gameNumber !== gameNumber && <span aria-hidden className="ml-1 text-accent">●</span>}
            </button>
          ))}
        </div>
      )}

      {conflicts.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-amber-300">
          <p className="font-medium">มีการเลือกฮีโร่ซ้ำที่ผิดกฎ Global BP (เพราะแก้เกมก่อนหน้า)</p>
          <ul className="mt-1 list-disc pl-4">
            {conflicts.slice(0, 3).map((c) => (
              <li key={`${c.gameNumber}-${c.team}-${c.hero}`}>
                เกม {c.gameNumber}: {c.team === "mine" ? "ทีมคุณ" : "ทีมศัตรู"}เลือก {heroName(c.hero)} ซ้ำ
              </li>
            ))}
          </ul>
          {conflicts.length > 3 && <p className="mt-1">และอีก {conflicts.length - 3} รายการ</p>}
        </div>
      )}
    </section>
  );
}
