import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { locale, t } from "@/i18n";

type DateTimePickerProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
};

function parseLocalDateTime(value: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return undefined;
  const [, y, m, d, h, min] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), Number(h), Number(min));
  return date.getFullYear() === Number(y) && date.getMonth() === Number(m) - 1 &&
    date.getDate() === Number(d) && date.getHours() === Number(h) && date.getMinutes() === Number(min)
    ? date
    : undefined;
}

function toLocalDateTime(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function withDate(date: Date, time: string): Date {
  const [hours, minutes] = /^\d{2}:\d{2}$/.test(time) ? time.split(":").map(Number) : [9, 0];
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
}

/** Date-time picker using the shared shadcn-style Calendar and Popover primitives. */
export function DateTimePicker({ label, value, onChange, className }: DateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const selected = parseLocalDateTime(value);
  const displayValue = selected
    ? `${new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(selected)} · ${String(selected.getHours()).padStart(2, "0")}:${String(selected.getMinutes()).padStart(2, "0")}`
    : t("เลือกวันที่และเวลา");
  const timeValue = selected
    ? `${String(selected.getHours()).padStart(2, "0")}:${String(selected.getMinutes()).padStart(2, "0")}`
    : "09:00";

  return (
    <div className={cn("min-w-0", className)}>
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger={
          <button
            type="button"
            aria-label={label}
            className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-border bg-bg-surface px-3 text-left text-sm text-text transition-colors hover:border-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className={cn("min-w-0 truncate", !selected && "text-text-faint")}>{displayValue}</span>
            <CalendarDays className="h-4 w-4 shrink-0 text-text-muted" />
          </button>
        }
      >
        <div className="space-y-3 p-3">
          <Calendar
            selected={selected}
            month={selected}
            onSelect={(date) => onChange(toLocalDateTime(withDate(date, timeValue)))}
          />
          <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
            <label className="flex items-center gap-2 text-xs text-text-muted">
              {t("เวลา")}<input
                aria-label={t("เวลา {label}", { label })}
                type="time"
                value={timeValue}
                onChange={(event) => {
                  const date = selected ?? new Date();
                  onChange(toLocalDateTime(withDate(date, event.target.value)));
                }}
                className="h-9 rounded-md border border-border bg-bg-raised px-2 text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:text-sm"
              />
            </label>
            <button
              type="button"
              onClick={() => { onChange(""); setOpen(false); }}
              disabled={!value}
              className="min-h-9 rounded-md px-3 text-xs text-text-muted hover:bg-bg-raised hover:text-text disabled:opacity-40"
            >
              {t("ล้างค่า")}</button>
          </div>
        </div>
      </Popover>
    </div>
  );
}
