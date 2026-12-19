import { useState } from "react";
import { FilterIcon } from "@/components/FilterIcon";
import { cn } from "@/lib/utils";

type FilterChipProps = {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: string;
  showLabel?: boolean;
  size?: "sm" | "md";
  /** Keep the icon column stable while role/lane metadata is loading. */
  reserveIconSpace?: boolean;
};

/**
 * Classes of the shared chip look. Use it only for elements that cannot be a FilterChip because their semantics differ
 * (role="tab" buttons, a chip that also carries other content); plain single/multi-select filters use <FilterChip>.
 */
export function filterChipClass(active: boolean, size: "sm" | "md" = "sm"): string {
  return cn(
    "flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
    size === "md" ? "text-sm" : "text-xs",
    active ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted hover:text-text"
  );
}

/** Shared selected/unselected filter control. Use md for denser option sets and sm for icon-led filters. */
export function FilterChip({
  active,
  onClick,
  label,
  icon,
  showLabel = false,
  size = "sm",
  reserveIconSpace = false,
}: FilterChipProps) {
  const [failedIcon, setFailedIcon] = useState<string | null>(null);
  const showIcon = !!icon && failedIcon !== icon;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={filterChipClass(active, size)}
    >
      {(showIcon || reserveIconSpace) && (
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
          {showIcon && <FilterIcon icon={icon} label={label} className={active ? "icon-on-accent" : undefined} onError={() => setFailedIcon(icon ?? null)} />}
        </span>
      )}
      <span className={showIcon && !showLabel && size === "sm" ? "hidden sm:inline" : undefined}>{label}</span>
    </button>
  );
}
