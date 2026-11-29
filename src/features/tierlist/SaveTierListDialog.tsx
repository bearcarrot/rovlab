import { useState } from "react";
import { Modal } from "@/features/community/Modal";
import { Switch } from "@/features/community/Switch";
import { TIER_DESC_MAX, TIER_PATCH_MAX } from "@/services/userTierLists";
import type { Visibility } from "@/services/draftSeries";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";

export interface SaveTierListValues {
  description: string;
  patch: string;
  visibility: Visibility;
}

export function SaveTierListDialog({
  name,
  initial,
  editing,
  busy,
  onCancel,
  onSave,
}: {
  name: string; // comes from the editor's name field (edit it there)
  initial: SaveTierListValues;
  editing: boolean; // true when the editor holds an already saved list
  busy: boolean;
  onCancel: () => void;
  onSave: (v: SaveTierListValues, asCopy: boolean) => void;
}) {
  const [v, setV] = useState(initial);
  return (
    <Modal title={t("บันทึก Tier List")} onClose={busy ? () => {} : onCancel}>
      <div className="space-y-3">
        <p className="text-sm">
          <span className="text-xs text-text-faint">{t("ชื่อ:")}{" "}</span>
          <span className="font-medium">{name}</span>
          <span className="block text-xs text-text-faint">{t("แก้ชื่อได้ที่ช่องชื่อ Tier List ในหน้าจัดอันดับ")}</span>
        </p>
        <label className="block">
          <span className="mb-1 block text-xs text-text-faint">{t("Patch / Season (ไม่บังคับ)")}</span>
          <Input
            value={v.patch}
            maxLength={TIER_PATCH_MAX}
            onChange={(e) => setV({ ...v, patch: e.target.value })}
            className="bg-bg"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-text-faint">{t("รายละเอียด (ไม่บังคับ)")}</span>
          <Textarea
            value={v.description}
            maxLength={TIER_DESC_MAX}
            rows={3}
            onChange={(e) => setV({ ...v, description: e.target.value })}
            className="min-h-0 resize-none bg-bg"
          />
        </label>
        <div className="space-y-1">
          <Switch
            checked={v.visibility === "public"}
            onChange={(on) => setV({ ...v, visibility: on ? "public" : "private" })}
            label={t("เผยแพร่ใน Community")}
          />
          <p className="text-xs text-text-faint">
            {v.visibility === "public" ? t("แสดงใน Community Tier List (เป็นสำเนา ณ เวลาที่เผยแพร่)") : t("ส่วนตัว — เห็นเฉพาะคุณ")}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" disabled={busy} onClick={onCancel} className="rounded-lg border border-border px-3 py-2 text-sm text-text-muted hover:text-text">
            {t("ยกเลิก")}</button>
          {editing && (
            <button type="button" disabled={busy} onClick={() => onSave(v, true)} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-bg-raised">
              {t("บันทึกเป็นสำเนาใหม่")}</button>
          )}
          <button type="button" disabled={busy} onClick={() => onSave(v, false)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-60">
            {busy ? t("กำลังบันทึก…") : t("บันทึก")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
