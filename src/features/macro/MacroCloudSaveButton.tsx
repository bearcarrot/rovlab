import { useState } from "react";
import { Bookmark, Loader2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { confirmDialog } from "@/features/community/confirm";
import { getMyMacroBySourceId, getRememberedMyMacroVersion, syncMyMacro } from "@/services/myMacros";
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
      // One lookup, then one version-guarded write (syncMyMacro does not look up again).
      const existing = await getMyMacroBySourceId(user.id, scenario.id);
      if (existing) {
        const remembered = getRememberedMyMacroVersion(user.id, scenario.id);
        // This device last saw an older Cloud version: it was changed from another device since.
        const stale = remembered !== null && remembered !== existing.version;
        const confirmed = await confirmDialog({
          title: t("อัปเดต Macro บน Cloud?"),
          message: stale
            ? t("Cloud มีเวอร์ชันใหม่กว่า (v{version}) จากอีกอุปกรณ์ การบันทึกจะเขียนทับเวอร์ชันนั้น", { version: existing.version })
            : existing.visibility === "public" && !existing.hidden
              ? t("Macro นี้เผยแพร่ใน Community อยู่ การบันทึกจะอัปเดตสำเนาสาธารณะทันที")
              : t("จะเขียนทับข้อมูล Cloud เวอร์ชันล่าสุดของ Scenario นี้ โดยไม่เปลี่ยนสถานะ Private หรือ Public"),
          confirmLabel: t("อัปเดต Cloud"),
          danger: stale,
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
      className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
      title={t("บันทึก")}
      aria-label={t("บันทึก")}
    >
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Bookmark size={16} />}
      <span>{t("บันทึก")}</span>
    </button>
  );
}
