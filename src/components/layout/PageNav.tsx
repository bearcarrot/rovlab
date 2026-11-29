import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { t } from "@/i18n";

export type Crumb = { label: string; to?: string };

export function PageNav({ crumbs, fallback = "/" }: { crumbs: Crumb[]; fallback?: string }) {
  const navigate = useNavigate();

  function goBack() {
    // idx > 0 = มีหน้าก่อนหน้าในแอปเรา (กันเปิดลิงก์ตรงแล้วย้อนออกนอกเว็บ)
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(fallback);
  }

  return (
    <div className="mb-4 flex min-h-10 items-center gap-2">
      <button
        type="button"
        onClick={goBack}
        aria-label={t("ย้อนกลับ")}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-surface text-text-muted transition-colors hover:border-accent/40 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>

      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="no-scrollbar flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs text-text-faint">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={i} className="flex items-center gap-1">
                {i > 0 && <ChevronRight aria-hidden="true" className="h-3 w-3 shrink-0" />}
                {c.to && !last ? (
                  <Link to={c.to} className="rounded-sm transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                    {t(c.label)}
                  </Link>
                ) : (
                  <span aria-current={last ? "page" : undefined} className={last ? "max-w-[50vw] truncate text-text-muted" : ""}>
                    {t(c.label)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
