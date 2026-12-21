import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { locale, t } from "@/i18n";

type DatePickerProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
};

function parseDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : undefined;
}

function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(date: Date | undefined): string {
  return date
    ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(date)
    : t("เลือกวันที่");
}

/** Date picker built from the shared shadcn-style Calendar and Popover primitives. */
export function DatePicker({ label, value, onChange, min, max }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = parseDate(value);
  const minDate = parseDate(min ?? "");
  const maxDate = parseDate(max ?? "");
  const today = new Date();
  const todayValue = toISO(today);
  const todayAllowed = (!minDate || today >= minDate) && (!maxDate || today <= maxDate);

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      ariaLabel={label}
      trigger={
        <button
          type="button"
          aria-label={label}
          className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-bg-surface px-3 text-left text-sm text-text transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span className={cn("min-w-0 truncate", !selected && "text-text-faint")}>{formatDate(selected)}</span>
          <CalendarDays className="h-4 w-4 shrink-0 text-text-muted" />
        </button>
      }
    >
      <div className="space-y-2 p-3" aria-label={label}>
        <Calendar
          key={value}
          selected={selected}
          month={selected}
          minDate={minDate}
          maxDate={maxDate}
          onSelect={(date) => { onChange(toISO(date)); setOpen(false); }}
        />
        <div className="flex items-center justify-between border-t border-border pt-2">
          <button
            type="button"
            onClick={() => { onChange(""); setOpen(false); }}
            disabled={!selected}
            className="min-h-9 px-2 text-xs text-text-muted hover:text-text disabled:opacity-40"
          >
            {t("ล้างวันที่")}</button>
          <button
            type="button"
            onClick={() => { onChange(todayValue); setOpen(false); }}
            disabled={!todayAllowed}
            className="min-h-9 rounded-md px-3 text-xs font-medium text-accent hover:bg-accent/10 disabled:opacity-40"
          >
            {t("วันนี้")}</button>
        </div>
      </div>
    </Popover>
  );
}
