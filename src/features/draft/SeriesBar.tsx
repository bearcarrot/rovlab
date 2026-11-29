import { useMemo } from "react";
import { Redo2, RotateCcw, Trash2, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/select";
import { confirmDialog } from "@/features/community/confirm";
import { Switch } from "@/features/community/Switch";
import type { DraftSessionApi } from "./useDraftSession";
import { droppedGameCount, findRestrictionConflicts, isGameEmpty, type SeriesFormat } from "./series";
import { t } from "@/i18n";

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
        title: t("เปลี่ยนเป็น {v}?", { v: FORMAT_LABEL[next] }),
        message: t("Draft ของ {dropped} เกมที่เกินจำนวนจะถูกลบ (ย้อนกลับได้ด้วยปุ่มเลิกทำ)", { dropped }),
        confirmLabel: t("เปลี่ยนรูปแบบ"),
        danger: true,
      }))
    )
      return;
    ds.setFormat(next);
  }

  async function onResetSeries() {
    const ok = await confirmDialog({
      title: t("รีเซ็ตทุกเกมในซีรีส์นี้?"),
      message: t("Pick และ Ban ของทุกเกมจะถูกล้าง (ย้อนกลับได้ด้วยปุ่มเลิกทำ)"),
      confirmLabel: t("รีเซ็ตทั้งหมด"),
      danger: true,
    });
    if (ok) ds.resetSeries();
  }

  return (
    <section className="space-y-2" aria-label={t("ตั้งค่าซีรีส์")}>
      <div className="flex flex-wrap items-center gap-2">
        {!rank && (
          <div className="w-full min-w-0 sm:w-56">
            <span className="sr-only" id="draft-format-label">{t("รูปแบบการแข่งขัน")}</span>
            <Select
              value={series.format}
              onChange={(event) => void onFormat(event.target.value as SeriesFormat)}
              aria-labelledby="draft-format-label"
              className="h-10"
            >
              {(Object.keys(FORMAT_LABEL) as SeriesFormat[]).map((format) => (
                <option key={format} value={format}>
                  {FORMAT_LABEL[format]}
                </option>
              ))}
            </Select>
          </div>
        )}

        {isSeries && (
          <span className="rounded-lg border border-border px-2.5 py-1.5">
            <Switch checked={series.globalBanPick} onChange={(on) => ds.setGlobal(on)} label="Global BP" />
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" className={iconBtn} disabled={!ds.canUndo} onClick={ds.undo} aria-label={t("เลิกทำ")}>
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={iconBtn} disabled={!ds.canRedo} onClick={ds.redo} aria-label={t("ทำซ้ำ")}>
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={iconBtn} onClick={ds.resetGame}>
            <RotateCcw className="h-3.5 w-3.5" />
            {isSeries ? t("รีเซ็ตเกมนี้") : t("รีเซ็ต")}
          </button>
          {isSeries && (
            <button type="button" className={cn(iconBtn, "hover:text-loss")} onClick={() => void onResetSeries()}>
              <Trash2 className="h-3.5 w-3.5" />
              {t("รีเซ็ตทั้งหมด")}</button>
          )}
        </div>
      </div>

      {isSeries && (
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label={t("เกมในซีรีส์")}>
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
        <div role="alert" className="rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs text-warn">
          <p className="font-medium">{t("มีการเลือกฮีโร่ซ้ำที่ผิดกฎ Global BP (เพราะแก้เกมก่อนหน้า)")}</p>
          <ul className="mt-1 list-disc pl-4">
            {conflicts.slice(0, 3).map((c) => (
              <li key={`${c.gameNumber}-${c.team}-${c.hero}`}>
                {t("เกม")}{" "}{c.gameNumber}: {c.team === "mine" ? t("ทีมคุณ") : t("ทีมศัตรู")}{t("เลือก")}{" "}{heroName(c.hero)} {" "}{t("ซ้ำ")}</li>
            ))}
          </ul>
          {conflicts.length > 3 && <p className="mt-1">{t("และอีก {v} รายการ", { v: conflicts.length - 3 })}</p>}
        </div>
      )}
    </section>
  );
}
