import { useState } from "react";
import { Link2, Loader2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Modal } from "@/features/community/Modal";
import { confirmDialog } from "@/features/community/confirm";
import { deleteCommunityMacro, getOwnedCommunityMacro, publishCommunityMacro, setCommunityMacroVisibility } from "@/services/communityMacros";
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
  const [existing, setExisting] = useState<{ id: string; visibility: "public" | "private" } | null>(null);

  async function openShare() {
    setTitle(scenario.name);
    setOpen(true);
    if (!user) { setExisting(null); return; }
    try { setExisting(await getOwnedCommunityMacro(user.id, scenario.id)); }
    catch { setExisting(null); }
  }

  async function makePrivate() {
    if (!user || !existing || busy) return;
    setBusy(true);
    try { await setCommunityMacroVisibility(user.id, scenario.id, "private"); setExisting({ ...existing, visibility: "private" }); toast.success(t("นำ Scenario ออกจาก Community แล้ว")); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("เปลี่ยนสถานะไม่สำเร็จ")); }
    finally { setBusy(false); }
  }

  async function removePublished() {
    if (!user || !existing || busy) return;
    const confirmed = await confirmDialog({ title: t("ลบ Scenario จาก Community?"), message: t("ลิงก์แชร์นี้จะใช้งานไม่ได้ และไม่สามารถกู้คืนรายการที่เผยแพร่ได้"), confirmLabel: t("ลบถาวร"), danger: true });
    if (!confirmed) return;
    setBusy(true);
    try { await deleteCommunityMacro(user.id, scenario.id); setExisting(null); toast.success(t("ลบ Scenario จาก Community แล้ว")); }
    catch (error) { toast.error(error instanceof Error ? error.message : t("ลบไม่สำเร็จ")); }
    finally { setBusy(false); }
  }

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
      <button
        type="button"
        onClick={() => void openShare()}
        className="flex min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-bg-surface py-2 text-sm font-medium text-text hover:bg-bg-raised disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:basis-auto sm:px-4"
      >
        <Link2 size={16} />{t("แชร์ลิงก์")}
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
          {existing?.visibility === "public" && <div className="flex flex-wrap gap-2 rounded-lg border border-border p-2"><span className="mr-auto self-center text-xs text-text-muted">{t("เผยแพร่ใน Community แล้ว")}</span><button type="button" onClick={() => void makePrivate()} disabled={busy} className="min-h-10 rounded-lg border border-border px-3 text-xs">{t("เปลี่ยนเป็น Private")}</button><button type="button" onClick={() => void removePublished()} disabled={busy} className="min-h-10 rounded-lg border border-loss/40 px-3 text-xs text-loss">{t("ลบจาก Community")}</button></div>}
          {existing?.visibility === "private" && <p className="text-xs text-text-muted">{t("Scenario นี้ถูกตั้งเป็น Private อยู่")}</p>}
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
