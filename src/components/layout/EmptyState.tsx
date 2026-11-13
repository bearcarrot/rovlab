import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div
      role="status"
      className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-border bg-bg-surface/40 px-4 py-10 text-center sm:min-h-52 sm:py-12"
    >
      {Icon && <Icon aria-hidden="true" className="h-8 w-8 text-text-faint" strokeWidth={1.5} />}
      <p className="font-display text-sm font-medium text-text">{title}</p>
      <p className="max-w-xs text-sm leading-relaxed text-text-muted">{description}</p>
    </div>
  );
}
