import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { locale, t } from "@/i18n";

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
const monthFormatter = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" });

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
  const today = startOfDay(new Date()).getTime();
  const start = rangeStart ? startOfDay(rangeStart).getTime() : null;
  const end = rangeEnd ? startOfDay(rangeEnd).getTime() : null;
  const rangeLow = start !== null && end !== null ? Math.min(start, end) : null;
  const rangeHigh = start !== null && end !== null ? Math.max(start, end) : null;

  return (
    <div className={cn("w-[min(19rem,calc(100vw-2.5rem))] select-none rounded-xl bg-bg-surface p-3 text-text", className)}>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label={t("เดือนก่อนหน้า")} onClick={() => setVisibleMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-muted hover:bg-bg-raised hover:text-text">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-sm font-semibold">{monthFormatter.format(visibleMonth)}</div>
        <button type="button" aria-label={t("เดือนถัดไป")} onClick={() => setVisibleMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-text-muted hover:bg-bg-raised hover:text-text">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-x-0 gap-y-1">
        {weekdayLabels.map((label) => <div key={label} className="flex h-8 items-center justify-center text-[11px] font-medium text-text-faint">{t(label)}</div>)}
        {days.map((date) => {
          const time = startOfDay(date).getTime();
          const inMonth = date.getMonth() === visibleMonth.getMonth();
          const disabled = time < min || time > max;
          const isSelected = selected ? sameDay(date, selected) : false;
          const isToday = time === today;
          const inRange = rangeLow !== null && rangeHigh !== null && time >= rangeLow && time <= rangeHigh;
          const isRangeStart = inRange && time === rangeLow;
          const isRangeEnd = inRange && time === rangeHigh;
          const isRangeEdge = isRangeStart || isRangeEnd;
          return (
            <div key={time} className="relative flex h-9 min-w-0 items-center justify-center">
              {inRange && !isRangeEdge && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-1 left-0 right-0 bg-accent/12" />
              )}
              {isRangeStart && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-1 left-1/2 right-0 bg-accent/12" />
              )}
              {isRangeEnd && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-1 left-0 right-1/2 bg-accent/12" />
              )}
              <button
                type="button"
                aria-label={new Intl.DateTimeFormat(locale, { dateStyle: "full" }).format(date)}
                aria-pressed={isSelected}
                aria-current={isToday ? "date" : undefined}
                disabled={disabled}
                onClick={() => onSelect(date)}
                className={cn(
                  "relative z-[1] flex h-9 w-9 min-w-0 items-center justify-center rounded-full text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  !inMonth && "text-text-faint/50",
                  inMonth && "text-text-muted hover:bg-bg-raised hover:text-text",
                  inRange && !isRangeEdge && "text-text",
                  isToday && !isSelected && !isRangeEdge && "border border-accent bg-accent/10 font-semibold text-accent",
                  isRangeEdge && "bg-accent font-semibold text-accent-fg hover:bg-accent",
                  isSelected && !isRangeEdge && "bg-accent font-semibold text-accent-fg hover:bg-accent",
                  disabled && "pointer-events-none opacity-25"
                )}
              >
                {date.getDate()}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
