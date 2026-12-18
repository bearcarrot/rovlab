import { useState } from "react";
import { EyeOff, MoreHorizontal, Trash2, Flag } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsAdmin } from "@/features/auth/useIsAdmin";
import { useToast } from "@/components/ui/toast";
import { ContentReportButton } from "@/features/community/ContentReportButton";
import { confirmDialog } from "@/features/community/confirm";
import {
  deleteAdminGuide,
  deleteAdminMacro,
  deleteCommunityContent,
  setAdminGuideHidden,
  setAdminMacroHidden,
  setCommunityHidden,
} from "@/services/adminModeration";
import { deleteBuild, setBuildHidden } from "@/services/userBuilds";
import { deleteCombo, setComboFlags } from "@/services/combos";
import type { ContentReportKind } from "@/services/contentReports";
import { t } from "@/i18n";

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
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  async function hideContent() {
    setMenuOpen(false);
    const confirmed = await confirmDialog({
      title: t("ซ่อนเนื้อหานี้จาก Community?"),
      message: t("ผู้ใช้ทั่วไปจะไม่เห็นเนื้อหานี้อีก แต่ข้อมูลต้นฉบับจะยังคงอยู่"),
      confirmLabel: t("ซ่อนเนื้อหา"),
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      if (kind === "draft" || kind === "tier_list") await setCommunityHidden(kind, contentId, true);
      else if (kind === "build") await setBuildHidden(contentId, true);
      else if (kind === "macro") await setAdminMacroHidden(contentId, true);
      else if (kind === "guide") await setAdminGuideHidden(contentId, true);
      else await setComboFlags(contentId, { hidden: true });
      toast.success(t("ซ่อนเนื้อหาจาก Community แล้ว"));
      onModerated ? onModerated() : window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("ซ่อนเนื้อหาไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  async function deleteContent() {
    setMenuOpen(false);
    const confirmed = await confirmDialog({
      title: t("ลบเนื้อหานี้ถาวร?"),
      message: t("การลบไม่สามารถกู้คืนได้ กรุณาตรวจสอบก่อนยืนยัน"),
      confirmLabel: t("ลบถาวร"),
      danger: true,
    });
    if (!confirmed) return;

    setBusy(true);
    try {
      if (kind === "draft" || kind === "tier_list") await deleteCommunityContent(kind, contentId);
      else if (kind === "build") await deleteBuild(contentId);
      else if (kind === "macro") await deleteAdminMacro(contentId);
      else if (kind === "guide") await deleteAdminGuide(contentId);
      else await deleteCombo(contentId);
      toast.success(t("ลบเนื้อหาแล้ว"));
      onModerated ? onModerated() : window.location.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("ลบเนื้อหาไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("ตัวเลือกเนื้อหา")}
          title={t("ตัวเลือกเนื้อหา")}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-text-faint transition-colors hover:bg-bg-raised hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={() => { setMenuOpen(false); setReportOpen(true); }}>
          <Flag className="h-4 w-4" />{t("รายงานเนื้อหา")}
        </DropdownMenuItem>
        {isAdmin && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={busy} onSelect={() => void hideContent()} className="text-text-muted">
              <EyeOff className="h-4 w-4" /> {" "}{t("ซ่อนจาก Community")}</DropdownMenuItem>
            <DropdownMenuItem disabled={busy} onSelect={() => void deleteContent()} className="text-loss focus:bg-loss/10 focus:text-loss">
              <Trash2 className="h-4 w-4" /> {" "}{t("ลบถาวร")}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    <ContentReportButton
      kind={kind}
      contentId={contentId}
      hideTrigger
      open={reportOpen}
      onOpenChange={setReportOpen}
      onSubmitted={() => setReportOpen(false)}
    />
    </>
  );
}
