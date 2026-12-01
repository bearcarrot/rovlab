import { useEffect, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { getMyHandle, HANDLE_RE, communityError, updateMyHandle } from "@/services/community";
import { t } from "@/i18n";

// Edit the account username used for profile URLs and mentions.
export function HandleCard({ userId }: { userId: string }) {
  const toast = useToast();
  const [current, setCurrent] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMyHandle(userId)
      .then((h) => {
        if (cancelled) return;
        setCurrent(h);
        setValue(h ?? "");
      })
      .catch(() => {
        /* column not migrated yet or offline: hide the card */
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (current === null) return null;

  const valid = HANDLE_RE.test(value);
  const dirty = value !== current;

  async function save() {
    if (!valid || !dirty || busy) return;
    setBusy(true);
    try {
      await updateMyHandle(userId, value);
      setCurrent(value);
      toast.success(t("บันทึกชื่อผู้ใช้แล้ว"));
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      const text =
        code === "23505"
          ? t("ชื่อผู้ใช้นี้ถูกใช้แล้ว")
          : code === "23514"
            ? t("รูปแบบไม่ถูกต้อง")
            : communityError(e, t("บันทึกไม่สำเร็จ"));
      toast.error(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{t("ชื่อผู้ใช้")}</p>
      <div className="flex gap-2">
        {/* text-base on phones: iOS zooms in on a focused field smaller than 16px (same rule as the shared Input) */}
        <div className="flex flex-1 items-center rounded-lg border border-border bg-bg px-3 text-base focus-within:border-accent/60 sm:text-sm">
          <span className="text-text-faint">@</span>
          <input
            value={value}
            maxLength={20}
            onChange={(e) => setValue(e.target.value.trim())}
            aria-label={t("ชื่อผู้ใช้")}
            className="w-full bg-transparent py-2 pl-1 outline-none"
          />
        </div>
        <button
          type="button"
          onClick={save}
          disabled={!valid || !dirty || busy}
          className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-fg disabled:opacity-50"
        >
          {busy ? "..." : t("บันทึก")}
        </button>
      </div>
      <p className={`text-[11px] ${value && !valid ? "text-loss" : "text-text-faint"}`}>
        {t("3–20 ตัว ใช้ได้เฉพาะ A–Z, 0–9 และ _ — ใช้เป็นชื่อผู้ใช้และลิงก์โปรไฟล์ของคุณ")}</p>
    </div>
  );
}
