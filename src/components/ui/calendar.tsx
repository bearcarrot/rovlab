import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";

type CalendarProps = {
  selected?: Date;
  month?: Date;
  minDate?: Date;
  maxDate?: Date;
  rangeStart?: Date;
  rangeEnd?: Date;
  onSelect: (date: Date) => void;
  className?: string;
};

const weekdayLabels = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const monthFormatter = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric" });

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Lightweight shadcn-style calendar. Uses native Date APIs; no date library required. */
export function Calendar({
  selected,
  month,
  minDate,
  maxDate,
  rangeStart,
  rangeEnd,
  onSelect,
  className,
}: CalendarProps) {
  const [visibleMonth, setVisibleMonth] = useState(() => new Date((month ?? selected ?? new Date()).getFullYear(), (month ?? selected ?? new Date()).getMonth(), 1));
  const firstDay = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
  const gridStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1 - firstDay.getDay());
  const days = useMemo(
    () => Array.from({ length: 42 }, (_, index) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index)),
    [visibleMonth.getFullYear(), visibleMonth.getMonth()]
  );
  const min = minDate ? startOfDay(minDate).getTime() : Number.NEGATIVE_INFINITY;
  const max = maxDate ? startOfDay(maxDate).getTime() : Number.POSITIVE_INFINITY;
  const start = rangeStart ? startOfDay(rangeStart).getTime() : null;
  const end = rangeEnd ? startOfDay(rangeEnd).getTime() : null;

  return (
    <div className={cn("w-[min(19rem,calc(100vw-2.5rem))] select-none rounded-xl bg-bg-surface p-3 text-text", className)}>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => setVisibleMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-muted hover:bg-bg-raised hover:text-text">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold">{monthFormatter.format(visibleMonth)}</div>
        <button type="button" aria-label="เดือนถัดไป" onClick={() => setVisibleMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-muted hover:bg-bg-raised hover:text-text">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weekdayLabels.map((label) => <div key={label} className="flex h-8 items-center justify-center text-[11px] font-medium text-text-faint">{label}</div>)}
        {days.map((date) => {
          const time = startOfDay(date).getTime();
          const inMonth = date.getMonth() === visibleMonth.getMonth();
          const disabled = time < min || time > max;
          const isSelected = selected ? sameDay(date, selected) : false;
          const inRange = start !== null && end !== null && time >= Math.min(start, end) && time <= Math.max(start, end);
          return (
            <button
              key={time}
              type="button"
              aria-label={new Intl.DateTimeFormat("th-TH", { dateStyle: "full" }).format(date)}
              aria-pressed={isSelected}
              disabled={disabled}
              onClick={() => onSelect(date)}
              className={cn(
                "flex h-9 min-w-0 items-center justify-center rounded-lg text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                !inMonth && "text-text-faint/50",
                inMonth && "text-text-muted hover:bg-bg-raised hover:text-text",
                inRange && "bg-accent/10 text-text",
                isSelected && "bg-accent font-semibold text-accent-fg hover:bg-accent",
                disabled && "pointer-events-none opacity-25"
              )}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
