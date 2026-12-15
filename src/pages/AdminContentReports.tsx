import { useState } from "react";
import { Link } from "react-router-dom";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { FilterChip } from "@/components/ui/filter-chip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { listContentReports, updateContentReport, type ContentReportStatus } from "@/services/contentReports";
import { ADMIN_COUNTS_CHANGED } from "@/features/auth/adminMenuCounts";
import { uuidToShortId } from "@/features/share/shareId";

const KIND = { draft: "Draft", tier_list: "Tier List", combo: "Combo", build: "Item Build", macro: "Macro", guide: "คู่มือ" } as const;

const REASON = {
  spam: "สแปม / โฆษณา",
  abuse: "เนื้อหาไม่เหมาะสม",
  hate: "ถ้อยคำเกลียดชัง",
  misleading: "ข้อมูลหลอกลวง",
  other: "อื่น ๆ",
} as const;

const FILTERS: [ContentReportStatus | "all", string][] = [
  ["new", "ใหม่"],
  ["reviewed", "ตรวจแล้ว"],
  ["actioned", "ดำเนินการแล้ว"],
  ["dismissed", "ไม่รับเรื่อง"],
  ["all", "ทั้งหมด"],
];

const NEXT_LABEL: Record<"reviewed" | "actioned" | "dismissed", string> = {
  reviewed: "ตรวจแล้ว",
  actioned: "ดำเนินการแล้ว",
  dismissed: "ไม่รับเรื่อง",
};

// Combo ไม่มีหน้ารายละเอียดแยก จึงเปิดแท็บ Community ของหน้า Combo (route คือ /combo ไม่ใช่ /combos)
function contentHref(kind: keyof typeof KIND, id: string): string {
  if (kind === "macro") return `/macro/${uuidToShortId(id)}`;
  if (kind === "guide") return "/learn?tab=community";
  if (kind === "draft") return `/draft/${id}`;
  if (kind === "tier_list") return `/tier-list/${id}`;
  if (kind === "build") return `/build/view/${id}`;
  return "/combo?tab=community";
}

export function AdminContentReports() {
  const toast = useToast();
  const [status, setStatus] = useState<ContentReportStatus | "all">("new");
  const q = useAsync(() => listContentReports(status), [status]);

  async function change(id: string, next: ContentReportStatus) {
    try {
      await updateContentReport(id, next);
      toast.success("อัปเดตรายงานแล้ว");
      q.refetch();
      window.dispatchEvent(new Event(ADMIN_COUNTS_CHANGED)); // menu + tab badges drop right away
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "อัปเดตไม่สำเร็จ");
    }
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-4">
      <header>
        <h1 className="font-display text-2xl font-semibold tracking-tight">รายงาน Community</h1>
        <p className="mt-1 text-xs text-text-faint">ตรวจสอบรายงาน Draft, Tier List, Combo, Item Build, Macro และคู่มือ</p>
      </header>

      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="กรองสถานะ">
        {FILTERS.map(([v, l]) => (
          <FilterChip key={v} active={status === v} onClick={() => setStatus(v)} label={l} />
        ))}
      </div>

      {q.status === "loading" && (
        <div className="space-y-2">
          {[1, 2, 3].map((x) => (
            <Skeleton key={x} className="h-36" />
          ))}
        </div>
      )}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}
      {q.status === "success" && q.data.length === 0 && <EmptyState title="ไม่มีรายงาน" description="ยังไม่มีรายงานในสถานะนี้" />}
      {q.status === "success" && q.data.length > 0 && (
        <ul className="space-y-3">
          {q.data.map((r) => (
            <li key={r.id} className="space-y-3 rounded-card border border-border bg-bg-surface p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-1 text-accent">{KIND[r.kind]}</span>
                <span className="rounded-full border border-border px-2 py-1 text-text-muted">{REASON[r.reason]}</span>
                <span className="ml-auto text-text-faint">{new Date(r.createdAt).toLocaleString("th-TH")}</span>
              </div>
              <p className="font-medium">{r.title}</p>
              <p className="text-xs text-text-faint">ผู้รายงาน: {r.reporterName || "ผู้ใช้"}</p>
              {r.detail && <p className="whitespace-pre-wrap rounded-lg bg-bg-raised p-2.5 text-sm text-text-muted">{r.detail}</p>}
              <div className="flex flex-wrap gap-2">
                <Link
                  to={contentHref(r.kind, r.contentId)}
                  className="inline-flex min-h-9 items-center rounded-lg border border-accent/40 px-3 text-xs text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  เปิดเนื้อหา
                </Link>
                {(["reviewed", "actioned", "dismissed"] as const)
                  .filter((v) => v !== r.status)
                  .map((v) => (
                    <Button key={v} variant="outline" size="sm" onClick={() => void change(r.id, v)}>
                      {NEXT_LABEL[v]}
                    </Button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
