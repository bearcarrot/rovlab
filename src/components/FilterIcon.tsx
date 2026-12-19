import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type Props = {
  icon?: string | null;
  label: string;
  className?: string;
  /** Optional fallback text when the image is missing or fails to load. */
  fallback?: string;
  onError?: () => void;
  /** Load immediately when the icon is inside an animated/promoted card. */
  priority?: boolean;
};

/**
 * Shared renderer for role / lane metadata icons.
 * Keeps image loading and broken-image handling consistent across filters and profile views.
 */
export function FilterIcon({ icon, label, className, fallback, onError, priority = false }: Props) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [icon]);

  if (icon && !failed) {
    return (
      <img
        src={icon}
        alt=""
        aria-hidden="true"
        loading={priority ? "eager" : "lazy"}
        decoding={priority ? "sync" : "async"}
        referrerPolicy="no-referrer"
        className={cn("icon-mono h-5 w-5 shrink-0 object-contain", className)}
        onError={() => {
          setFailed(true);
          onError?.();
        }}
      />
    );
  }

  if (!fallback) return null;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-5 w-5 shrink-0 items-center justify-center rounded bg-bg-raised text-[10px] font-semibold uppercase text-text-faint",
        className
      )}
    >
      {fallback || Array.from(label)[0] || ""}
    </span>
  );
}
