import { useState } from "react";
import { Share2, Loader2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Modal } from "@/features/community/Modal";
import { publishCommunityMacro } from "@/services/communityMacros";
import { shareOrCopyLink } from "@/features/share/shareLink";
import { uuidToShortId } from "@/features/share/shareId";
import type { Scenario } from "./scenario";
import { t } from "@/i18n";

export function MacroShareButton({ scenario }: { scenario: Scenario }) {
  const { user } = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(scenario.name);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  async function publish() {
    if (!user) {
      toast.info(t("เข้าสู่ระบบเพื่อเผยแพร่ Scenario"));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const id = await publishCommunityMacro({ userId: user.id, scenario, title, description });
      const url = `${window.location.origin}/macro/${uuidToShortId(id)}`;
      const outcome = await shareOrCopyLink(url, title.trim());
      if (outcome === "shared") toast.success(t("เปิดเมนูแชร์แล้ว"));
      else if (outcome === "copied") toast.success(t("คัดลอกลิงก์แล้ว"));
      else if (outcome === "failed") window.prompt(t("คัดลอกลิงก์นี้"), url);
      setOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("เผยแพร่ Scenario ไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={() => { setTitle(scenario.name); setOpen(true); }} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-bg-surface px-3 py-2 text-sm text-text-muted hover:text-text">
        <Share2 size={16} />{t("เผยแพร่ / แชร์")}
      </button>
      {open && <Modal title={t("เผยแพร่ Macro Scenario")} onClose={busy ? () => {} : () => setOpen(false)}>
        <div className="space-y-3">
          <label className="block space-y-1 text-xs text-text-muted">{t("ชื่อ Scenario")}
            <Input value={title} maxLength={60} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="block space-y-1 text-xs text-text-muted">{t("คำอธิบาย (ไม่บังคับ)")}
            <Input value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <p className="text-xs leading-relaxed text-text-muted">{t("ระบบจะเผยแพร่ทุก Step เป็นสำเนาสาธารณะ ผู้รับลิงก์สามารถนำเข้าเป็น Scenario ของตัวเองได้")}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} disabled={busy} className="min-h-11 rounded-lg border border-border px-3 text-sm">{t("ยกเลิก")}</button>
            <button type="button" onClick={() => void publish()} disabled={busy || !title.trim()} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg disabled:opacity-60">
              {busy && <Loader2 size={15} className="animate-spin" />}{busy ? t("กำลังเผยแพร่…") : t("เผยแพร่และแชร์")}
            </button>
          </div>
        </div>
      </Modal>}
    </>
  );
}
