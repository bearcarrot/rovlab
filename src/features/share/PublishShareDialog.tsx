import { useState } from "react";
import { Modal } from "@/features/community/Modal";
import { Input } from "@/components/ui/input";
import { t } from "@/i18n";

// A share link points at the item's Community entry, so sharing a private/unsaved/changed item means
// saving it and publishing (or updating) it in Community first. This dialog makes that explicit.
export function PublishShareDialog({
  noun,
  initialName,
  fixedName,
  nameMax,
  updating,
  busy,
  onCancel,
  onConfirm,
}: {
  noun: string; // "Draft" | "Tier List"
  initialName?: string;
  /** Show the name read-only (Tier List: the name is edited in the editor, not here). */
  fixedName?: string;
  nameMax?: number;
  /** Already public: only pushes the current version. */
  updating: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (name: string) => void;
}) {
  const [name, setName] = useState(initialName ?? "");
  const finalName = (fixedName ?? name).trim();
  return (
    <Modal title={updating ? t("อัปเดต {noun} ที่แชร์", { noun }) : t("เผยแพร่เพื่อแชร์ลิงก์")} onClose={busy ? () => {} : onCancel}>
      <div className="space-y-3 text-sm">
        {fixedName === undefined ? (
          <label className="block">
            <span className="mb-1 block text-xs text-text-faint">{t("ชื่อ")}{" "}{noun}</span>
            <Input
              value={name}
              maxLength={nameMax}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("ตั้งชื่อ {noun} ของคุณ", { noun })}
              className="bg-bg"
            />
          </label>
        ) : (
          <p className="text-text-muted">
            {t("ชื่อ:")}{" "}<span className="font-medium text-text">{fixedName}</span>
          </p>
        )}
        <p className="text-xs text-text-muted">
          {updating
            ? t("{noun} นี้เผยแพร่ใน Community อยู่แล้ว จะอัปเดตเป็นเวอร์ชันปัจจุบัน (ไลก์เดิมยังอยู่) แล้วคัดลอกลิงก์", { noun })
            : t("ลิงก์แชร์ใช้ {noun} ที่เผยแพร่ใน Community: {noun2} จะถูกบันทึกในบัญชีของคุณ และทุกคนเห็นได้ในหน้า Community ต้องการเอาออกภายหลัง ตั้งเป็น Private (ลิงก์จะเปิดไม่ได้)", { noun, noun2: noun })}
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-lg border border-border px-3 py-2 text-text-muted hover:text-text disabled:opacity-60">
            {t("ยกเลิก")}</button>
          <button
            type="button"
            onClick={() => onConfirm(finalName)}
            disabled={busy || finalName === ""}
            className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-fg disabled:opacity-60"
          >
            {busy ? t("กำลังดำเนินการ…") : updating ? t("อัปเดตและแชร์") : t("เผยแพร่และแชร์")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
