import { useState } from "react";
import { confirmDialog } from "@/features/community/confirm";
import { Link } from "react-router-dom";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { FilterChip } from "@/components/ui/filter-chip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { adminRemoveProfileCover, listFriendReports, updateFriendReport, type FriendReportFilter, type FriendReportStatus } from "@/services/adminFriendReports";

const FILTERS: [FriendReportFilter, string][] = [
  ["new", "ใหม่"], ["reviewed", "ตรวจแล้ว"], ["actioned", "ดำเนินการแล้ว"], ["dismissed", "ไม่รับเรื่อง"], ["all", "ทั้งหมด"],
];
const REASONS = {
  spam: "สแปม",
  harassment: "คุกคาม / รบกวน",
  inappropriate: "พฤติกรรมไม่เหมาะสม",
  scam: "หลอกลวง",
  other: "อื่น ๆ",
} as const;
const NEXT: [Exclude<FriendReportStatus, "new">, string][] = [
  ["reviewed", "ตรวจแล้ว"], ["actioned", "ดำเนินการแล้ว"], ["dismissed", "ไม่รับเรื่อง"],
];

export function AdminFriendReports() {
  const toast = useToast();
  const [status, setStatus] = useState<FriendReportFilter>("new");
  const q = useAsync(() => listFriendReports(status), [status]);

  async function removeCover(userId: string, name: string) {
    if (!(await confirmDialog({ title: `ถอดภาพปกของ ${name} หรือไม่?`, confirmLabel: "ถอดภาพปก", danger: true }))) return;
    try {
      await adminRemoveProfileCover(userId);
      toast.success("ถอดภาพปกแล้ว");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ถอดภาพปกไม่สำเร็จ");
    }
  }

  async function change(id: string, next: Exclude<FriendReportStatus, "new">) {
    try {
      await updateFriendReport(id, next);
      toast.success("อัปเดตรายงานแล้ว");
      q.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "อัปเดตไม่สำเร็จ");
    }
  }

  return (
    <section className="mx-auto w-full max-w-5xl space-y-4">
      <header>
        <h1 className="font-display text-2xl font-semibold tracking-tight">รายงานผู้เล่น</h1>
        <p className="mt-1 text-xs text-text-faint">รายงานจาก Find Your Friend · ข้อมูลส่วนตัวจะแสดงเฉพาะผู้มีสิทธิ์แอดมิน</p>
      </header>
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="group" aria-label="กรองสถานะ">
        {FILTERS.map(([value, label]) => <FilterChip key={value} active={status === value} onClick={() => setStatus(value)} label={label} />)}
      </div>
      {q.status === "loading" && <div className="space-y-2">{[1,2,3].map((n) => <Skeleton key={n} className="h-36" />)}</div>}
      {q.status === "error" && <ErrorState message={q.message} onRetry={q.refetch} />}
      {q.status === "success" && q.data.length === 0 && <EmptyState title="ไม่มีรายงาน" description="ยังไม่มีรายงานในสถานะนี้" />}
      {q.status === "success" && q.data.length > 0 && (
        <ul className="space-y-3">
          {q.data.map((report) => (
            <li key={report.id} className="space-y-3 rounded-2xl border border-border bg-bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-accent/40 bg-accent/10 px-2 py-1 text-accent">{REASONS[report.reason]}</span>
                <span className="ml-auto text-text-faint">{new Date(report.created_at).toLocaleString("th-TH")}</span>
              </div>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p>ผู้รายงาน: <Link className="text-accent underline" to={`/players/${report.reporter_id}`}>{report.reporter_name}</Link></p>
                <p>ผู้ถูกรายงาน: <Link className="text-accent underline" to={`/players/${report.reported_user_id}`}>{report.reported_name}</Link></p>
              </div>
              {report.detail && <p className="whitespace-pre-wrap rounded-lg bg-bg-raised p-3 text-sm text-text-muted">{report.detail}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void removeCover(report.reported_user_id, report.reported_name)}>ถอดภาพปก</Button>
                {NEXT.filter(([next]) => next !== report.status).map(([next, label]) => <Button key={next} variant="outline" size="sm" onClick={() => void change(report.id, next)}>{label}</Button>)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
