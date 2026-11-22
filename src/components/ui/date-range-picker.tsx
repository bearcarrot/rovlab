import { CalendarRange } from "lucide-react";

type DateRangePickerProps = {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  className?: string;
};

/** Compact responsive date range control for filtering match history. */
export function DateRangePicker({
  from,
  to,
  onFromChange,
  onToChange,
  className = "",
}: DateRangePickerProps) {
  const inputClass =
    "block box-border h-10 w-full min-w-0 max-w-full rounded-lg border border-border bg-bg-raised px-2 text-sm text-text outline-none transition focus:border-accent focus:ring-1 focus:ring-accent";

  return (
    <fieldset className={`min-w-0 rounded-xl border border-border bg-bg-surface p-2 ${className}`}>
      <legend className="sr-only">ช่วงวันที่</legend>
      <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-medium text-text-muted">
        <CalendarRange className="h-3.5 w-3.5 shrink-0" />
        <span>ช่วงวันที่</span>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        <label className="min-w-0 space-y-1">
          <span className="block truncate px-1 text-[11px] text-text-faint">ตั้งแต่</span>
          <input
            type="date"
            aria-label="ตั้งแต่วันที่"
            value={from}
            max={to || undefined}
            onChange={(event) => onFromChange(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="min-w-0 space-y-1">
          <span className="block truncate px-1 text-[11px] text-text-faint">ถึง</span>
          <input
            type="date"
            aria-label="ถึงวันที่"
            value={to}
            min={from || undefined}
            onChange={(event) => onToChange(event.target.value)}
            className={inputClass}
          />
        </label>
      </div>
    </fieldset>
  );
}
