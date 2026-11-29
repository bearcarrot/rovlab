import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ROW_COLOR_PRESETS, TIER_LABEL_MAX, type TierRow } from "./tierData";
import { Input } from "@/components/ui/input";
import { t as tr } from "@/i18n";

const iconBtn = "rounded-md border border-border p-1.5 text-text hover:bg-bg-raised disabled:opacity-40 disabled:hover:bg-transparent";

/** Controls for one row: rename, recolor, move up/down, delete. Plain buttons/inputs, so touch and keyboard both work. */
export function TierRowEditor({
  row,
  index,
  count,
  onLabel,
  onColor,
  onMove,
  onDelete,
}: {
  row: TierRow;
  index: number;
  count: number;
  onLabel: (label: string) => void;
  onColor: (color: string) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(row.label);
  useEffect(() => setDraft(row.label), [row.label]);
  const pos = tr("แถวที่ {v}", { v: index + 1 });
  const commit = () => {
    const t = draft.trim();
    if (t && t !== row.label) onLabel(t);
    else setDraft(row.label); // empty label is not allowed: keep the previous one
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-bg px-2 py-1.5">
      <Input
        value={draft}
        maxLength={TIER_LABEL_MAX}
        aria-label={tr("ชื่อ {pos}", { pos })}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-9 w-24 rounded-md px-2"
      />
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={tr("สี {pos}", { pos })}>
        {ROW_COLOR_PRESETS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={tr("สี {c}", { c })}
            aria-pressed={row.color.toUpperCase() === c}
            onClick={() => onColor(c)}
            style={{ backgroundColor: c }}
            className={cn("h-6 w-6 rounded-full border", row.color.toUpperCase() === c ? "ring-2 ring-accent ring-offset-1 ring-offset-bg" : "border-border")}
          />
        ))}
        <input
          type="color"
          value={row.color.toLowerCase()}
          aria-label={tr("เลือกสีเอง {pos}", { pos })}
          onChange={(e) => onColor(e.target.value)}
          className="h-6 w-8 cursor-pointer rounded border border-border bg-transparent p-0"
        />
      </div>
      <div className="ml-auto flex items-center gap-1">
        <button type="button" aria-label={tr("เลื่อน {pos} ขึ้น", { pos })} disabled={index === 0} onClick={() => onMove(-1)} className={iconBtn}>
          <ArrowUp className="h-4 w-4" />
        </button>
        <button type="button" aria-label={tr("เลื่อน {pos} ลง", { pos })} disabled={index === count - 1} onClick={() => onMove(1)} className={iconBtn}>
          <ArrowDown className="h-4 w-4" />
        </button>
        <button type="button" aria-label={tr("ลบ {pos}", { pos })} disabled={count <= 1} onClick={onDelete} className={cn(iconBtn, "text-loss-fg")}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
