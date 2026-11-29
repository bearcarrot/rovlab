import { t } from "@/i18n";
export function PageLoadingState() {
  return (
    <div
      role="status"
      aria-label={t("กำลังโหลดหน้า")}
      aria-busy="true"
      className="min-h-[50vh] space-y-5"
    >
      <div aria-hidden="true" className="space-y-2">
        <div className="h-3 w-24 animate-pulse rounded bg-bg-raised" />
        <div className="h-7 w-40 max-w-[70%] animate-pulse rounded bg-bg-raised" />
        <div className="h-4 w-64 max-w-full animate-pulse rounded bg-bg-raised" />
      </div>
      <div aria-hidden="true" className="grid gap-3 sm:grid-cols-2">
        <div className="h-28 animate-pulse rounded-card border border-border bg-bg-surface" />
        <div className="h-28 animate-pulse rounded-card border border-border bg-bg-surface" />
      </div>
      <div aria-hidden="true" className="h-52 animate-pulse rounded-card border border-border bg-bg-surface" />
    </div>
  );
}
