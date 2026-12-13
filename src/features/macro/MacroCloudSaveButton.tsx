import { useState } from "react";
import { Bookmark, Loader2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { confirmDialog } from "@/features/community/confirm";
import { getMyMacroBySourceId, syncMyMacro } from "@/services/myMacros";
import type { Scenario } from "./scenario";
import { t } from "@/i18n";

export function MacroCloudSaveButton({ scenario }: { scenario: Scenario }) {
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function saveToCloud() {
    if (!user) {
      toast.info(t("เข้าสู่ระบบเพื่อบันทึก Macro ขึ้น Cloud"));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const existing = await getMyMacroBySourceId(user.id, scenario.id);
      if (existing) {
        const confirmed = await confirmDialog({
          title: t("อัปเดต Macro บน Cloud?"),
          message: t("จะเขียนทับข้อมูล Cloud เวอร์ชันล่าสุดของ Scenario นี้ โดยไม่เปลี่ยนสถานะ Private หรือ Public"),
          confirmLabel: t("อัปเดต Cloud"),
        });
        if (!confirmed) return;
      }
      const result = await syncMyMacro({
        userId: user.id,
        scenario,
        expectedVersion: existing?.version ?? null,
      });
      toast.success(result.visibility === "public" ? t("อัปเดต Macro บน Cloud และ Community แล้ว") : t("บันทึก Macro ขึ้น Cloud แล้ว"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("บันทึก Macro ขึ้น Cloud ไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void saveToCloud()}
      disabled={busy}
      className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-bg-surface px-3 text-sm font-medium text-text hover:bg-bg-raised disabled:cursor-not-allowed disabled:opacity-60"
      title={t("บันทึก Macro ขึ้น Cloud")}
      aria-label={t("บันทึก Macro ขึ้น Cloud")}
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Bookmark size={16} />}
      <span>{t("บันทึก Cloud")}</span>
    </button>
  );
}
