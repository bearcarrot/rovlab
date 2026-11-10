import { useEffect, useState } from "react";
import { FilterIcon } from "@/components/FilterIcon";
import { cn } from "@/lib/utils";

type FilterChipProps = {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: string;
  showLabel?: boolean;
  size?: "sm" | "md";
};

/** Shared selected/unselected filter control. Use md for denser option sets and sm for icon-led filters. */
export function FilterChip({
  active,
  onClick,
  label,
  icon,
  showLabel = false,
  size = "sm",
}: FilterChipProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [icon]);
  const showIcon = !!icon && !failed;
  const sizeClass = size === "md"
    ? "min-h-9 px-3.5 py-1.5 text-sm"
    : "py-1.5 text-xs";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn(
        "flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        sizeClass,
        showIcon && size === "sm" && !showLabel ? "px-2.5 sm:px-3" : showIcon && size === "sm" ? "px-2.5" : undefined,
        showIcon && size === "sm" && !showLabel ? "sm:gap-1.5" : undefined,
        active ? "border-accent bg-accent text-accent-fg" : "border-border bg-bg-surface text-text-muted hover:text-text"
      )}
    >
      {showIcon && <FilterIcon icon={icon} label={label} onError={() => setFailed(true)} />}
      <span className={showIcon && !showLabel && size === "sm" ? "hidden sm:inline" : undefined}>{label}</span>
    </button>
  );
}
