import type { KeyboardEventHandler } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { t } from "@/i18n";

type SearchFieldProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  ariaLabel: string;
  inputType?: "text" | "search";
  autoComplete?: string;
  autoFocus?: boolean;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  className?: string;
};

/** Shared search control for listing pages. Keeps height, icon, focus and clear action consistent. */
export function SearchClearButton({ onClear, className }: { onClear: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={t("ล้างคำค้นหา")}
      title={t("ล้างคำค้นหา")}
      className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-text-faint transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", className)}
    >
      <X aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

export function SearchField({ value, onChange, placeholder, ariaLabel, inputType = "text", autoComplete, autoFocus, onKeyDown, className }: SearchFieldProps) {
  return (
    <div className={cn(
      "flex h-11 min-w-0 items-center gap-2 rounded-lg border border-border bg-bg-surface px-3 transition-colors focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20",
      className
    )}>
      <Search aria-hidden="true" className="h-4 w-4 shrink-0 text-text-faint" />
      <Input
        type={inputType}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown}
        className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-0 shadow-none focus:border-0 focus:ring-0 sm:text-sm"
      />
      {value.length > 0 && <SearchClearButton onClear={() => onChange("")} /> }
    </div>
  );
}
