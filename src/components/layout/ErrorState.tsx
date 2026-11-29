import { AlertTriangle } from "lucide-react";
import { t } from "@/i18n";

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-card border border-loss/30 bg-loss/5 px-4 py-10 text-center sm:min-h-52 sm:py-12"
    >
      <AlertTriangle aria-hidden="true" className="h-8 w-8 text-loss" strokeWidth={1.5} />
      <p className="font-display text-sm font-medium text-text">{t("โหลดข้อมูลไม่สำเร็จ")}</p>
      <p className="max-w-xs text-sm leading-relaxed text-text-muted">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-bg-raised px-4 py-2 text-sm font-medium text-text transition-colors hover:border-accent/40 hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
        >
          {t("ลองอีกครั้ง")}</button>
      )}
    </div>
  );
}
