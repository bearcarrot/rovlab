import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { withNext } from "@/features/auth/nav";
import { t } from "@/i18n";

export function AuthRequiredCard({
  icon: Icon,
  title,
  description,
  loginTo,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  loginTo: string;
}) {
  return (
    <section className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-card border border-dashed border-border bg-bg-surface/40 px-4 py-8 text-center sm:min-h-52">
      <Icon aria-hidden="true" className="h-8 w-8 text-text-faint" strokeWidth={1.5} />
      <div className="space-y-1">
        <h2 className="font-display text-sm font-medium text-text">{title}</h2>
        <p className="mx-auto max-w-xs text-sm leading-relaxed text-text-muted">{description}</p>
      </div>
      <Link to={withNext("/login", loginTo)} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg transition hover:brightness-105">
        {t("เข้าสู่ระบบ")}
      </Link>
    </section>
  );
}
