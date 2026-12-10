import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Inbox, Mail, RefreshCw } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { useAsync } from "@/hooks/useAsync";
import { FilterChip } from "@/components/ui/filter-chip";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { ADMIN_COUNTS_CHANGED } from "@/features/auth/adminMenuCounts";
import {
  CONTACT_TOPICS,
  getContactCounts,
  listContactMessages,
  updateContactMessage,
  replyToContactMessage,
  type ContactRow,
  type ContactStatus,
} from "@/services/contact";

const PAGE = 20;

const STATUS_FILTERS: [ContactStatus | "all", string][] = [
  ["new", "ใหม่"],
  ["replied", "ตอบแล้ว"],
  ["closed", "ปิดเรื่อง"],
  ["all", "ทั้งหมด"],
];
const STATUS_LABEL: Record<ContactStatus, string> = { new: "ใหม่", replied: "ตอบแล้ว", closed: "ปิดเรื่อง" };
const STATUS_STYLE: Record<ContactStatus, string> = {
  new: "border-loss/40 bg-loss/10 text-loss",
  replied: "border-win/40 bg-win/10 text-win",
  closed: "border-border bg-bg-raised text-text-muted",
};
// ปุ่มเปลี่ยนสถานะ (ตัวที่เป็นสถานะปัจจุบันจะไม่แสดง)
const SET_STATUS: [ContactStatus, string][] = [
  ["replied", "ตอบแล้ว"],
  ["closed", "ปิดเรื่อง"],
  ["new", "กลับไปเป็นใหม่"],
];
const TOPIC_LABEL = Object.fromEntries(CONTACT_TOPICS.map((t) => [t.value, t.label]));

// อีเมลมาจากผู้ใช้ (ส่งตรงเข้า RPC ได้): ทำปุ่มตอบกลับเฉพาะรูปแบบปลอดภัย กันการแทรก header ใน mailto (?bcc=...)
const SAFE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

const fmt = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleString("th-TH", {
        day: "numeric",
        month: "short",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Bangkok",
      })
    : "—";

const BTN =
  "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 text-xs font-medium transition " +
  "active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50";
const BTN_SECONDARY = `${BTN} border border-border bg-bg-raised text-text hover:border-text-faint`;

function ContactCard({ row, onChanged }: { row: ContactRow; onChanged: () => void }) {
  const toast = useToast();
  const [note, setNote] = useState(row.adminNote ?? "");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const member = row.displayName || row.handle;
  const canReply = SAFE_EMAIL.test(row.email);
  const canNotifyReply = Boolean(row.userId);
  const important = row.topic === "privacy" || row.topic === "copyright" || row.topic === "bug_report";
  const subject = `Re: [RoV LAB] ${TOPIC_LABEL[row.topic] ?? "ติดต่อ"}`;

  useEffect(() => {
    setNote(row.adminNote ?? "");
    setReply("");
  }, [row.id, row.adminNote, row.adminReply]);

  async function sendReply() {
    if (!canNotifyReply || !reply.trim()) return;
    setBusy(true);
    try {
      await replyToContactMessage(row.id, reply);
      setReply("");
      toast.success("ส่งการแจ้งเตือนตอบกลับแล้ว");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ส่งข้อความตอบกลับไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: ContactStatus) {
    setBusy(true);
    try {
      await updateContactMessage(row.id, status, note);
      toast.success("บันทึกแล้ว");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-3 rounded-card border border-border bg-bg-surface p-3">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className={cn("rounded-full border px-2 py-0.5 leading-none", STATUS_STYLE[row.status])}>
          {STATUS_LABEL[row.status]}
        </span>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 leading-none",
            important ? "border-accent/40 bg-accent/10 text-accent" : "border-border bg-bg-raised text-text-muted"
          )}
        >
          {TOPIC_LABEL[row.topic] ?? row.topic}
        </span>
        <span className="ml-auto text-text-faint">{fmt(row.createdAt)}</span>
      </div>

      <div className="space-y-0.5 text-sm">
        <p className="break-words font-medium">{row.name}</p>
        <p className="break-all text-xs text-text-muted">{row.email}</p>
        {member && (
          <p className="break-words text-[11px] text-text-faint">
            สมาชิก: {member}
            {row.handle && row.displayName ? ` @${row.handle}` : ""}
          </p>
        )}
      </div>

      <p className="whitespace-pre-wrap break-words rounded-lg border border-border bg-bg-raised/50 p-2.5 text-sm">
        {row.message}
      </p>

      {row.adminReply && (
        <div className="space-y-1 rounded-lg border border-accent/25 bg-accent/5 p-3">
          <p className="text-xs font-semibold text-accent">ข้อความตอบกลับล่าสุด · {fmt(row.adminRepliedAt)}</p>
          <p className="whitespace-pre-wrap break-words text-sm text-text">{row.adminReply}</p>
        </div>
      )}
      {canNotifyReply ? (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-text" htmlFor={"contact-reply-" + row.id}>ตอบกลับผ่านการแจ้งเตือนใน RoV LAB</label>
          <Textarea id={"contact-reply-" + row.id} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} rows={3} placeholder="พิมพ์ข้อความที่ต้องการแจ้งกลับผู้ใช้..." className="w-full resize-y rounded-lg border border-border bg-bg-surface px-3 py-2 text-base outline-none placeholder:text-text-faint focus:border-accent sm:text-sm" />
          <Button type="button" disabled={busy || !reply.trim()} onClick={() => void sendReply()} className={BTN + " bg-accent text-accent-fg"}>ตอบกลับ</Button>
        </div>
      ) : (
        <p className="rounded-lg border border-border bg-bg-raised/50 px-3 py-2 text-xs text-text-faint">ผู้ส่งเป็นผู้เยี่ยมชมที่ไม่ได้เข้าสู่ระบบ จึงส่งการแจ้งเตือนกลับใน RoV LAB ไม่ได้ · ใช้ปุ่มตอบทางอีเมลแทน</p>
      )}
      <div className="space-y-2">
        <label className="block text-xs text-text-faint" htmlFor={`contact-note-${row.id}`}>
          บันทึกของแอดมิน {row.reviewedAt ? `· อัปเดตเมื่อ ${fmt(row.reviewedAt)}` : ""}
        </label>
        <Textarea
          id={`contact-note-${row.id}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          rows={2}
          placeholder="เช่น ตอบทางอีเมลแล้ว / ลบบัญชีแล้ว"
          className="w-full resize-none rounded-lg border border-border bg-bg-surface px-3 py-2 text-base outline-none placeholder:text-text-faint focus:border-accent sm:text-sm"
        />
        <div className="flex flex-wrap gap-2">
          {canReply && (
            <a
              href={`mailto:${row.email}?subject=${encodeURIComponent(subject)}`}
              className={`${BTN} bg-accent text-accent-fg`}
            >
              <Mail className="h-4 w-4" aria-hidden="true" /> ตอบทางอีเมล
            </a>
          )}
          {SET_STATUS.filter(([s]) => s !== row.status).map(([s, label]) => (
            <Button key={s} type="button" disabled={busy} onClick={() => void setStatus(s)} className={BTN_SECONDARY}>
              {label}
            </Button>
          ))}
          {note.trim() !== (row.adminNote ?? "") && (
            <Button type="button" disabled={busy} onClick={() => void setStatus(row.status)} className={BTN_SECONDARY}>
              บันทึกข้อความ
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

// แท็บ "ข้อความติดต่อ" ในหน้า /admin: อ่านข้อความ ตอบทางอีเมล/แจ้งเตือนในแอป และเปลี่ยนสถานะ
// ทุกการเรียกผ่าน RPC ที่เช็ค is_admin() ฝั่งเซิร์ฟเวอร์
export function AdminContact() {
  const [status, setStatus] = useState<ContactStatus | "all">("new");
  const [page, setPage] = useState(0);

  const countsQ = useAsync(() => getContactCounts(), []);
  const listQ = useAsync(() => listContactMessages({ status, offset: page * PAGE, limit: PAGE }), [status, page]);
  const total = listQ.status === "success" ? listQ.data.total : 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  function refresh() {
    countsQ.refetch();
    listQ.refetch();
    // ให้ badge ที่เมนู/แท็บรีเฟรชตาม
    window.dispatchEvent(new Event(ADMIN_COUNTS_CHANGED));
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">ข้อความติดต่อ</h1>
          <p className="mt-1 text-xs text-text-faint">
            {countsQ.status === "success"
              ? `ใหม่ ${countsQ.data.newCount.toLocaleString()} · ทั้งหมด ${countsQ.data.total.toLocaleString()}`
              : "ข้อความที่ผู้ใช้ส่งจากหน้าติดต่อเรา"}
          </p>
        </div>
        <Button
          size="icon"
          type="button"
          onClick={refresh}
          aria-label="รีเฟรช"
          className="h-9 w-9 p-0 shrink-0 rounded-lg border border-border text-text-muted hover:text-text"
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      <div role="group" aria-label="กรองสถานะ" className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {STATUS_FILTERS.map(([k, label]) => (
          <FilterChip
            key={k}
            active={status === k}
            onClick={() => {
              setStatus(k);
              setPage(0);
            }}
            label={label}
          />
        ))}
      </div>

      {listQ.status === "loading" && (
        <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-40" />)}</div>
      )}
      {listQ.status === "error" && <ErrorState message={listQ.message} onRetry={listQ.refetch} />}
      {listQ.status === "success" && listQ.data.rows.length === 0 && (
        <EmptyState icon={Inbox} title="ไม่มีข้อความ" description="ลองเปลี่ยนตัวกรอง หรือรอผู้ใช้ส่งข้อความ" />
      )}
      {listQ.status === "success" && listQ.data.rows.length > 0 && (
        <>
          <p className="text-xs text-text-muted">
            {total.toLocaleString()} รายการ · หน้า {page + 1}/{pages}
          </p>
          <ul className="space-y-3.5">
            {[...listQ.data.rows].sort((a, b) => (a.topic === "privacy" || a.topic === "copyright" ? 0 : a.topic === "bug_report" || a.topic === "data_error" ? 1 : 2) - (b.topic === "privacy" || b.topic === "copyright" ? 0 : b.topic === "bug_report" || b.topic === "data_error" ? 1 : 2)).map((r) => (
              <ContactCard key={r.id} row={r} onChanged={refresh} />
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2">
            <Button type="button" className={BTN_SECONDARY} disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
              <ChevronLeft className="h-4 w-4" /> ก่อนหน้า
            </Button>
            <Button type="button" className={BTN_SECONDARY} disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
              ถัดไป <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
