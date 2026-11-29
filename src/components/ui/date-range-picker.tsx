import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { locale, t } from "@/i18n";

type DateRangePickerProps = {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  className?: string;
};

function parseDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : undefined;
}

function toISODate(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function formatDate(date: Date | undefined, placeholder: string) {
  return date ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(date) : placeholder;
}

/** Responsive shadcn-style date range picker built from shared Calendar and Popover primitives. */
export function DateRangePicker({ from, to, onFromChange, onToChange, className = "" }: DateRangePickerProps) {
  const [openField, setOpenField] = useState<"from" | "to" | null>(null);
  const fromDate = parseDate(from);
  const toDate = parseDate(to);

  const triggerClass = "flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-bg-raised px-3 text-left text-sm text-text transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/30";
  const field = (key: "from" | "to", label: string, date: Date | undefined) => (
    <div className="min-w-0 space-y-1">
      <span className="block px-1 text-[11px] text-text-faint">{label}</span>
      <Popover
        open={openField === key}
        onOpenChange={(open) => setOpenField(open ? key : null)}
        align={key === "to" ? "end" : "start"}
        trigger={
          <button type="button" className={triggerClass} aria-label={label}>
            <span className={cn("min-w-0 truncate", !date && "text-text-faint")}>{formatDate(date, t("เลือกวันที่"))}</span>
            <CalendarDays className="h-4 w-4 shrink-0 text-text-faint" />
          </button>
        }
      >
        <Calendar
          selected={date}
          month={date}
          minDate={key === "to" ? fromDate : undefined}
          maxDate={key === "from" ? toDate : undefined}
          rangeStart={fromDate}
          rangeEnd={toDate}
          onSelect={(nextDate) => {
            if (key === "from") {
              onFromChange(toISODate(nextDate));
              if (toDate && nextDate > toDate) onToChange("");
            } else {
              onToChange(toISODate(nextDate));
            }
            setOpenField(null);
          }}
        />
      </Popover>
    </div>
  );

  return (
    <fieldset className={cn("min-w-0 rounded-xl border border-border bg-bg-surface p-2", className)}>
      <legend className="sr-only">{t("ช่วงวันที่")}</legend>
      <div className="mb-1.5 flex items-center gap-1.5 px-1 text-xs font-medium text-text-muted">
        <CalendarDays className="h-3.5 w-3.5 shrink-0" />
        <span>{t("ช่วงวันที่")}</span>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-2">
        {field("from", t("ตั้งแต่"), fromDate)}
        {field("to", t("ถึง"), toDate)}
      </div>
    </fieldset>
  );
}
