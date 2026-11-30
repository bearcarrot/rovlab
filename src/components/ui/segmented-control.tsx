import { cn } from "@/lib/utils";

type SegmentedControlProps<T extends string | boolean> = {
  /** Accessible name of the whole group */
  label: string;
  value: T;
  options: { value: T; label: string }[];
  /** Called only when the choice changes; tapping the current one does nothing */
  onChange: (value: T) => void;
};

/**
 * One choice out of a few, shown as one joined bar (Draft mode, Settings theme and language).
 * Use FilterChip for filters, where options may wrap or allow several at once.
 */
export function SegmentedControl<T extends string | boolean>({ label, value, options, onChange }: SegmentedControlProps<T>) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 rounded-lg border border-border bg-bg-surface p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!active) onChange(o.value);
            }}
            className={cn(
              "min-h-9 whitespace-nowrap rounded-md px-4 text-sm font-medium transition-colors",
              active ? "bg-accent text-accent-fg" : "text-text-muted hover:text-text"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
