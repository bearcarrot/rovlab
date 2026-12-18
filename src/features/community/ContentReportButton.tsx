import { useState, type ButtonHTMLAttributes, type MouseEventHandler } from "react";
import { createPortal } from "react-dom";
import { Flag, X } from "lucide-react";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { submitContentReport, type ContentReportKind, type ContentReportReason } from "@/services/contentReports";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";

const REASONS: { value: ContentReportReason; label: string }[] = [
  { value: "spam", label: "สแปม / โฆษณา" },
  { value: "abuse", label: "เนื้อหาไม่เหมาะสม" },
  { value: "hate", label: "ถ้อยคำเกลียดชัง" },
  { value: "misleading", label: "ข้อมูลหลอกลวง / ทำให้เข้าใจผิด" },
  { value: "other", label: "อื่น ๆ" },
];

export function ContentReportButton({
  kind,
  contentId,
  menuItem = false,
  open,
  onOpenChange,
  hideTrigger = false,
  onSubmitted,
  onOpen,
  onClick: triggerOnClick,
  className: triggerClassName,
  ...triggerProps
}: {
  kind: ContentReportKind;
  contentId: string;
  /** Render as a text action inside the community three-dot menu. */
  menuItem?: boolean;
  /** Control the dialog from a stable parent when the trigger lives in a popup menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  onSubmitted?: () => void;
  /** Close the parent popup before the report dialog opens. */
  onOpen?: () => void;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  onClick?: MouseEventHandler<HTMLButtonElement>;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = open ?? internalOpen;
  const setDialogOpen = (value: boolean) => {
    if (open === undefined) setInternalOpen(value);
    onOpenChange?.(value);
  };
  const [reason, setReason] = useState<ContentReportReason>("other");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user) {
      toast.info(t("เข้าสู่ระบบก่อนแจ้งรายงาน"));
      return;
    }
    setBusy(true);
    try {
      await submitContentReport({ kind, contentId, reason, detail });
      toast.success(t("ส่งรายงานให้ทีมงานแล้ว"));
      setDialogOpen(false);
      setDetail("");
      onSubmitted?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("ส่งรายงานไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!hideTrigger && <button
        type="button"
        aria-label={t("รายงานเนื้อหา")}
        title={t("รายงานเนื้อหา")}
        role={menuItem ? "menuitem" : undefined}
        {...triggerProps}
        onClick={(event) => { triggerOnClick?.(event); setDialogOpen(true); onOpen?.(); }}
        className={cn(
          menuItem
            ? "flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text"
            : "inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-faint hover:bg-bg-raised hover:text-text",
          triggerClassName
        )}
      >
        <Flag aria-hidden="true" className="h-4 w-4" />
        {menuItem && <span>{t("รายงานเนื้อหา")}</span>}
      </button>}
      {isOpen && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDialogOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="content-report-title"
            className="w-full max-w-md space-y-3 rounded-t-2xl border border-border bg-bg-surface p-4 shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 id="content-report-title" className="font-display font-semibold">{t("รายงานเนื้อหานี้")}</h2>
              <button type="button" aria-label={t("ปิด")} onClick={() => setDialogOpen(false)} className="rounded-lg p-1 text-text-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-text-faint">{t("รายงานได้หนึ่งครั้งต่อเนื้อหา ทีมงานจะตรวจสอบตามความเหมาะสม")}</p>
            <label className="block text-xs text-text-muted">
              {t("เหตุผล")}<Select autoFocus value={reason} onChange={(event) => setReason(event.target.value as ContentReportReason)} className="mt-1 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm">
                {REASONS.map((item) => <option key={item.value} value={item.value}>{t(item.label)}</option>)}
              </Select>
            </label>
            <label className="block text-xs text-text-muted">
              {t("รายละเอียดเพิ่มเติม (ไม่บังคับ)")}<Textarea value={detail} onChange={(event) => setDetail(event.target.value)} maxLength={500} rows={3} className="mt-1 min-h-0 resize-y bg-bg" placeholder={t("ระบุรายละเอียด...")} />
            </label>
            {!user && <p className="text-xs text-text-faint">{t("ต้องเข้าสู่ระบบก่อนส่งรายงาน")}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDialogOpen(false)} className="rounded-lg border border-border px-3 py-2 text-sm">{t("ยกเลิก")}</button>
              <button type="button" disabled={busy || !user} onClick={() => void submit()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-50">
                {busy ? t("กำลังส่ง…") : t("ส่งรายงาน")}
              </button>
            </div>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}
