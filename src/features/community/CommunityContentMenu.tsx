import { useRef, useState } from "react";
import { EyeOff, MoreHorizontal, Trash2 } from "lucide-react";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useToast } from "@/components/ui/toast";
import { ContentReportButton } from "@/features/community/ContentReportButton";
import { confirmDialog } from "@/features/community/confirm";
import { deleteCommunityContent, setCommunityHidden } from "@/services/adminModeration";
import { deleteBuild, setBuildHidden } from "@/services/userBuilds";
import { deleteCombo, setComboFlags } from "@/services/combos";
import type { ContentReportKind } from "@/services/contentReports";

export function CommunityContentMenu({
  kind,
  contentId,
  onModerated,
}: {
  kind: ContentReportKind;
  contentId: string;
  /** Refresh or remove the card after a successful moderation action. */
  onModerated?: () => void;
}) {
  const { isAdmin } = useIsAdmin();
  const toast = useToast();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const [busy, setBusy] = useState(false);

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false;
  }

  async function hideContent() {
    const confirmed = await confirmDialog({
      title: "ซ่อนเนื้อหานี้จาก Community?",
      message: "ผู้ใช้ทั่วไปจะไม่เห็นเนื้อหานี้อีก แต่ข้อมูลต้นฉบับจะยังคงอยู่",
      confirmLabel: "ซ่อนเนื้อหา",
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      if (kind === "draft" || kind === "tier_list") await setCommunityHidden(kind, contentId, true);
      else if (kind === "build") await setBuildHidden(contentId, true);
      else await setComboFlags(contentId, { hidden: true });
      toast.success("ซ่อนเนื้อหาจาก Community แล้ว");
      closeMenu();
      if (onModerated) onModerated();
      else window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ซ่อนเนื้อหาไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function deleteContent() {
    const confirmed = await confirmDialog({
      title: "ลบเนื้อหานี้ถาวร?",
      message: "การลบไม่สามารถกู้คืนได้ กรุณาตรวจสอบก่อนยืนยัน",
      confirmLabel: "ลบถาวร",
      danger: true,
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      if (kind === "draft" || kind === "tier_list") await deleteCommunityContent(kind, contentId);
      else if (kind === "build") await deleteBuild(contentId);
      else await deleteCombo(contentId);
      toast.success("ลบเนื้อหาแล้ว");
      closeMenu();
      if (onModerated) onModerated();
      else window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ลบเนื้อหาไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details ref={menuRef} className="relative">
      <summary
        aria-label="ตัวเลือกเนื้อหา"
        title="ตัวเลือกเนื้อหา"
        className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg text-text-faint transition-colors hover:bg-bg-raised hover:text-text [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal className="h-5 w-5" />
      </summary>
      <div role="menu" className="absolute right-0 z-40 mt-1 min-w-44 overflow-hidden rounded-xl border border-border bg-bg-surface p-1.5 shadow-xl">
        <ContentReportButton kind={kind} contentId={contentId} menuItem onSubmitted={closeMenu} />
        {isAdmin && (
          <>
            <div className="my-1 border-t border-border" />
            <button type="button" role="menuitem" disabled={busy} onClick={() => void hideContent()} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-text-muted transition-colors hover:bg-bg-raised hover:text-text disabled:opacity-50">
              <EyeOff className="h-4 w-4" /> ซ่อนจาก Community
            </button>
            <button type="button" role="menuitem" disabled={busy} onClick={() => void deleteContent()} className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-loss transition-colors hover:bg-loss/10 disabled:opacity-50">
              <Trash2 className="h-4 w-4" /> ลบถาวร
            </button>
          </>
        )}
      </div>
    </details>
  );
}
