import { useMemo, useRef } from "react";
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

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function DatePicker({ label, value, onChange, min, max }: DatePickerProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const selected = parseDate(value);
  const today = new Date();
  const shownMonth = selected ?? today;
  const [year, month] = [shownMonth.getFullYear(), shownMonth.getMonth()];
  const firstDay = new Date(year, month, 1);
  const gridStart = new Date(year, month, 1 - firstDay.getDay());
  const days = useMemo(
    () => Array.from({ length: 42 }, (_, index) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index)),
    [year, month]
  );
  const minDate = parseDate(min ?? "");
  const maxDate = parseDate(max ?? "");
  const monthLabel = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric" }).format(firstDay);
  const displayValue = selected
    ? new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric" }).format(selected)
    : "เลือกวันที่";

  function changeMonth(offset: number) {
    const next = new Date(year, month + offset, 1);
    // Move the selected date's visible month without changing the selected value.
    const trigger = detailsRef.current?.querySelector<HTMLButtonElement>("[data-month-trigger]");
    if (trigger) trigger.dataset.month = toISO(next);
    detailsRef.current?.setAttribute("data-view-month", toISO(next));
    detailsRef.current?.dispatchEvent(new CustomEvent("date-month-change"));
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
      <DatePickerCalendar
        year={year}
        month={month}
        days={days}
        selected={selected}
        today={today}
        minDate={minDate}
        maxDate={maxDate}
        label={label}
        onSelect={(date) => {
          onChange(toISO(date));
          if (detailsRef.current) detailsRef.current.open = false;
        }}
        onClear={() => {
          onChange("");
          if (detailsRef.current) detailsRef.current.open = false;
        }}
        onMonth={changeMonth}
        detailsRef={detailsRef}
      />
    </details>
  );
}

function DatePickerCalendar({
  year,
  month,
  days,
  selected,
  today,
  minDate,
  maxDate,
  label,
  onSelect,
  onClear,
  onMonth,
  detailsRef,
}: {
  year: number;
  month: number;
  days: Date[];
  selected: Date | null;
  today: Date;
  minDate: Date | null;
  maxDate: Date | null;
  label: string;
  onSelect: (date: Date) => void;
  onClear: () => void;
  onMonth: (offset: number) => void;
  detailsRef: React.RefObject<HTMLDetailsElement>;
}) {
  const [, forceRender] = useStateCalendarVersion();
  const viewMonth = parseDate(detailsRef.current?.dataset.viewMonth ?? "");
  const activeYear = viewMonth?.getFullYear() ?? year;
  const activeMonth = viewMonth?.getMonth() ?? month;
  const activeFirst = new Date(activeYear, activeMonth, 1);
  const activeStart = new Date(activeYear, activeMonth, 1 - activeFirst.getDay());
  const activeDays = Array.from({ length: 42 }, (_, index) => new Date(activeStart.getFullYear(), activeStart.getMonth(), activeStart.getDate() + index));
  const activeLabel = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric" }).format(activeFirst);
  void days;
  void forceRender;

  return (
    <div className="absolute right-0 z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-xl border border-border bg-bg-surface p-3 shadow-xl">
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="เดือนก่อนหน้า" onClick={() => { onMonth(-1); forceRender(); }} className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-text-muted hover:bg-bg-raised hover:text-text">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <p className="text-sm font-semibold capitalize">{activeLabel}</p>
        <button type="button" aria-label="เดือนถัดไป" onClick={() => { onMonth(1); forceRender(); }} className="flex h-9 w-9 items-center justify-center rounded-md border border-border text-text-muted hover:bg-bg-raised hover:text-text">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="mb-1 grid grid-cols-7 gap-1">
        {["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"].map((day) => <span key={day} className="flex h-8 items-center justify-center text-[11px] font-medium text-text-faint">{day}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {activeDays.map((date) => {
          const iso = toISO(date);
          const outside = date.getMonth() !== activeMonth;
          const disabled = (!!minDate && date < minDate) || (!!maxDate && date > maxDate);
          const isSelected = !!selected && sameDay(date, selected);
          const isToday = sameDay(date, today);
          return (
            <button
              key={iso}
              type="button"
              disabled={disabled}
              aria-label={new Intl.DateTimeFormat("th-TH", { dateStyle: "full" }).format(date)}
              aria-pressed={isSelected}
              onClick={() => onSelect(date)}
              className={`flex h-9 items-center justify-center rounded-md text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:pointer-events-none disabled:opacity-25 ${isSelected ? "bg-accent font-semibold text-accent-fg" : outside ? "text-text-faint/50" : "text-text hover:bg-bg-raised"} ${isToday && !isSelected ? "ring-1 ring-accent/60" : ""}`}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border pt-2">
        <button type="button" onClick={onClear} disabled={!selected} className="min-h-9 px-2 text-xs text-text-muted hover:text-text disabled:opacity-40">ล้างวันที่</button>
        <button type="button" onClick={() => { onSelect(today); }} disabled={(!!minDate && today < minDate) || (!!maxDate && today > maxDate)} className="min-h-9 rounded-md px-3 text-xs font-medium text-accent hover:bg-accent/10 disabled:opacity-40">วันนี้</button>
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

function useStateCalendarVersion(): [number, () => void] {
  const ref = useRef(0);
  return [ref.current, () => { ref.current += 1; }];
}
