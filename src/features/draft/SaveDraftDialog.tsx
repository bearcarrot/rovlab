import { useState } from "react";
import { Modal } from "@/features/community/Modal";
import { Switch } from "@/features/community/Switch";
import { DRAFT_DESC_MAX, DRAFT_NAME_MAX, type Visibility } from "@/services/draftSeries";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";

export interface SaveDraftValues {
  name: string;
  description: string;
  visibility: Visibility;
}

export function SaveDraftDialog({
  initial,
  editing,
  busy,
  onCancel,
  onSave,
}: {
  initial: SaveDraftValues;
  editing: boolean; // true when the editor holds an already saved draft
  busy: boolean;
  onCancel: () => void;
  onSave: (v: SaveDraftValues, asCopy: boolean) => void;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState("");

  function submit(asCopy: boolean) {
    if (v.name.trim() === "") {
      setError(v.visibility === "public" ? t("กรุณาตั้งชื่อ Draft ก่อนเผยแพร่") : t("กรุณาตั้งชื่อ Draft"));
      return;
    }
    onSave(v, asCopy);
  }

  return (
    <Modal title={t("บันทึก Draft")} onClose={busy ? () => {} : onCancel}>
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs text-text-faint">{t("ชื่อ Draft")}</span>
          <input
            value={v.name}
            maxLength={DRAFT_NAME_MAX}
            onChange={(e) => {
              setV({ ...v, name: e.target.value });
              setError("");
            }}
            className="w-full rounded-lg border border-border bg-bg px-3 py-2 text-base outline-none focus:border-accent/60 sm:text-sm"
            autoFocus
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-text-faint">{t("รายละเอียด (ไม่บังคับ)")}</span>
          <Textarea
            value={v.description}
            maxLength={DRAFT_DESC_MAX}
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
            {v.visibility === "public" ? t("แสดงใน Community Draft (เป็นสำเนา ณ เวลาที่เผยแพร่)") : t("ส่วนตัว — เห็นเฉพาะคุณ")}
          </p>
        </div>
        {error && <p role="alert" className="text-xs text-loss">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" disabled={busy} onClick={onCancel} className="rounded-lg border border-border px-3 py-2 text-sm text-text-muted hover:text-text">
            {t("ยกเลิก")}</button>
          {editing && (
            <button type="button" disabled={busy} onClick={() => submit(true)} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-bg-raised">
              {t("บันทึกเป็นสำเนาใหม่")}</button>
          )}
          <button type="button" disabled={busy} onClick={() => submit(false)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-fg disabled:opacity-60">
            {busy ? t("กำลังบันทึก…") : t("บันทึก")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
