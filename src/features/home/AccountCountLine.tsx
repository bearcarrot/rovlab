import { useEffect, useState } from "react";
import { Eye, Users } from "lucide-react";
import { getAccountCount, getVisitorCount } from "@/services/publicStats";
import { t } from "@/i18n";

// Compact social-proof line under the Hero. The count is the number of registered accounts (not active users), rounded down
// to hundreds by the server. While loading we reserve one line of height (no layout shift); if there is no valid value the
// whole line is removed instead of showing an invented number. Today's unique visitors (Cloudflare, counted by IP) load
// independently and, if unavailable, only that part is omitted.
export function AccountCountLine() {
  const [count, setCount] = useState<number | null | undefined>(undefined);
  const [visitors, setVisitors] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    void getAccountCount().then((v) => {
      if (alive) setCount(v);
    });
    void getVisitorCount().then((v) => {
      if (alive) setVisitors(v);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (count === null) return null;

  return (
    <p className="flex min-h-6 flex-wrap items-center justify-center gap-x-2 gap-y-1 px-2 text-center text-sm text-text-muted">
      {count !== undefined && (
        <>
          <Users className="h-4 w-4 shrink-0 text-text-faint" aria-hidden="true" />
          <span>
            <span className="font-display font-semibold tabular-nums text-accent">{count.toLocaleString("en-US")}+</span>{" "}
            {t("บัญชีผู้ใช้")}</span>
          {visitors !== null && (
            <>
              <span aria-hidden="true" className="text-text-faint">
                ·
              </span>
              <Eye className="h-4 w-4 shrink-0 text-text-faint" aria-hidden="true" />
              <span>
                <span className="font-display font-semibold tabular-nums text-accent">{visitors.toLocaleString("en-US")}</span>{" "}
                {t("ผู้เข้าชมวันนี้")}</span>
            </>
          )}
          <span aria-hidden="true" className="text-text-faint">
            ·
          </span>
          <span>{t("ใช้งานฟรี")}</span>
          <span aria-hidden="true" className="text-text-faint">
            ·
          </span>
          <span>{t("พัฒนาเพื่อชุมชน RoV")}</span>
        </>
      )}
    </p>
  );
}
