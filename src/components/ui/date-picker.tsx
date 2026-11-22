import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

type DatePickerProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
};

function parseDate(value: string): Date | null {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function DatePicker({ label, value, onChange, min, max }: DatePickerProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const selected = parseDate(value);
  const today = new Date();
  const [viewMonth, setViewMonth] = useState(() => {
    const initial = selected ?? today;
    return new Date(initial.getFullYear(), initial.getMonth(), 1);
  });
  const minDate = parseDate(min ?? "");
  const maxDate = parseDate(max ?? "");

  useEffect(() => {
    if (selected) setViewMonth(new Date(selected.getFullYear(), selected.getMonth(), 1));
  }, [value]);

  const days = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
    return Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  }, [viewMonth]);

  const monthLabel = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric" }).format(viewMonth);
  const displayValue = selected
    ? new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric" }).format(selected)
    : "เลือกวันที่";

  function selectDate(date: Date) {
    onChange(toISO(date));
    if (detailsRef.current) detailsRef.current.open = false;
  }

  return (
    <details ref={detailsRef} className="group relative min-w-0">
      <summary
        aria-label={label}
        className="flex h-10 w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg border border-border bg-bg-surface px-3 text-left text-sm text-text transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden"
      >
        <span className={selected ? "truncate" : "truncate text-text-faint"}>{displayValue}</span>
        <CalendarDays className="h-4 w-4 shrink-0 text-text-muted" />
      </summary>
      <div className="absolute right-0 z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-xl border border-border bg-bg-surface p-3 shadow-xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => setViewMonth((date) => new Date(date.getFullYear(), date.getMonth() - 1, 1))} className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-text-muted hover:bg-bg-raised hover:text-text">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="text-sm font-semibold capitalize">{monthLabel}</p>
          <button type="button" aria-label="เดือนถัดไป" onClick={() => setViewMonth((date) => new Date(date.getFullYear(), date.getMonth() + 1, 1))} className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-text-muted hover:bg-bg-raised hover:text-text">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="mb-1 grid grid-cols-7 gap-1">
          {["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"].map((day) => <span key={day} className="flex h-8 items-center justify-center text-[11px] font-medium text-text-faint">{day}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((date) => {
            const outside = date.getMonth() !== viewMonth.getMonth();
            const disabled = (!!minDate && date < minDate) || (!!maxDate && date > maxDate);
            const isSelected = !!selected && sameDay(date, selected);
            const isToday = sameDay(date, today);
            return (
              <button
                key={toISO(date)}
                type="button"
                disabled={disabled}
                aria-label={new Intl.DateTimeFormat("th-TH", { dateStyle: "full" }).format(date)}
                aria-pressed={isSelected}
                onClick={() => selectDate(date)}
                className={`flex h-9 items-center justify-center rounded-md text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-25 ${isSelected ? "bg-accent font-semibold text-accent-fg" : outside ? "text-text-faint/50" : "text-text hover:bg-bg-raised"} ${isToday && !isSelected ? "ring-1 ring-accent/60" : ""}`}
              >
                {date.getDate()}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
          <button type="button" onClick={() => { onChange(""); if (detailsRef.current) detailsRef.current.open = false; }} disabled={!selected} className="min-h-9 px-2 text-xs text-text-muted hover:text-text disabled:opacity-40">ล้างวันที่</button>
          <button type="button" onClick={() => selectDate(today)} disabled={(!!minDate && today < minDate) || (!!maxDate && today > maxDate)} className="min-h-9 rounded-md px-3 text-xs font-medium text-accent hover:bg-accent/10 disabled:opacity-40">วันนี้</button>
        </div>
      </div>
    </details>
  );
}
