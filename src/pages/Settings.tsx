import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { lang, setLang, t } from "@/i18n";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/features/auth/AuthContext";
import { usePushDevice } from "@/features/push/usePushDevice";
import type { PushSupport } from "@/features/push/support";
import {
  THEME_CHANGE_EVENT,
  readActivitySoundsEnabled,
  readReducedMotionEnabled,
  readThemeMode,
  readSoundEnabled,
  readSeasonalEventsEnabled,
  resetSettings,
  setActivitySoundsEnabled,
  setReducedMotionEnabled,
  setSoundEnabled,
  setSeasonalEventsEnabled,
  setThemeMode,
  type ThemeMode,
} from "@/features/settings/preferences";

function Toggle({
  label,
  enabled,
  onChange,
  disabled = false,
  disabledText,
}: {
  label: string;
  enabled: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
  disabledText?: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <span
        className={`min-w-7 text-right text-xs font-medium ${disabled ? "text-text-muted" : enabled ? "text-accent" : "text-text-muted"}`}
        aria-hidden="true"
      >
        {disabled ? disabledText ?? t("เร็ว ๆ นี้") : enabled ? t("เปิด") : t("ปิด")}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange?.(!enabled)}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface disabled:cursor-not-allowed disabled:opacity-40 ${enabled ? "bg-accent" : "bg-bg-raised"}`}
      >
        <span
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${enabled ? "translate-x-6" : "translate-x-1"}`}
        />
      </button>
    </div>
  );
}

function SettingRow({
  title,
  description,
  children,
  disabled = false,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className={`flex min-h-[76px] items-center justify-between gap-4 py-4 ${disabled ? "opacity-55" : ""}`}>
      <div className="min-w-0 pr-2">
        <p className="text-sm font-medium text-text">{title}</p>
        {description && <p className="mt-1 text-xs leading-relaxed text-text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1">
      <h2 className="px-1 text-xs font-semibold tracking-wide text-text-muted">{title}</h2>
      <div className="divide-y divide-border/50 px-1">{children}</div>
    </section>
  );
}

// Why push cannot be turned on in this browser (support.ts). "ready" has no note.
// Each case says something different on purpose (#542): not installed, not supported, and blocked, where the place to
// unblock it depends on the platform: an iPhone/iPad Home Screen app has no browser site settings, only iOS Settings.
function pushNote(support: PushSupport): string | null {
  switch (support) {
    case "ios-install":
      return t("บน iPhone/iPad ให้เพิ่ม RoV LAB ไปยังหน้าจอโฮมก่อน (iOS 16.4 ขึ้นไป) แล้วเปิดจากไอคอนนั้น");
    case "in-app":
      return t("เปิดเว็บใน Safari หรือ Chrome ก่อน แอป LINE และ Facebook ไม่รองรับการแจ้งเตือน");
    case "denied-ios":
      return t("การแจ้งเตือนของ RoV LAB ถูกปิดไว้บนเครื่องนี้ เปิดได้ที่การตั้งค่า iOS › การแจ้งเตือน › RoV LAB ถ้าไม่เห็น RoV LAB ในรายการ ให้ลบไอคอนออกจากหน้าจอโฮม เปิดเว็บนี้ใน Safari แล้วเพิ่มลงหน้าจอโฮมใหม่ (แชร์ › เพิ่มลงหน้าจอโฮม) จากนั้นเปิดจากไอคอนนั้น");
    case "denied":
      return t("เบราว์เซอร์บล็อกการแจ้งเตือนของเว็บนี้ไว้ เปิดได้ที่การตั้งค่าเว็บไซต์ของเบราว์เซอร์");
    case "unsupported":
      return t("เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน");
    default:
      return null;
  }
}

// Web Push (docs/WEB_PUSH.md): this device on/off, then what to receive (saved on the account, all devices).
function PushSection() {
  const toast = useToast();
  const { user } = useAuth();
  const push = usePushDevice(user?.id);
  const note = pushNote(push.support);

  if (!user) {
    return (
      <Section title={t("การแจ้งเตือน")}>
        <SettingRow
          title={t("แจ้งเตือนบนอุปกรณ์นี้")}
          description={t("เข้าสู่ระบบเพื่อรับแจ้งเตือนเมื่อมีคนตอบคอมเมนต์ของคุณ")}
        >
          <Link
            to="/login"
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-border px-3 text-xs font-medium text-text-muted transition-colors hover:border-accent/50 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
          >
            {t("เข้าสู่ระบบ")}
          </Link>
        </SettingRow>
      </Section>
    );
  }

  // Keep this the first thing the tap does: push.toggle -> enablePush calls Notification.requestPermission() before any
  // other await, because iOS drops the user activation after an async step (tests/push/iosPermission.test.ts).
  const onToggle = async (on: boolean) => {
    try {
      await push.toggle(on);
      toast.success(on ? t("เปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว") : t("ปิดการแจ้งเตือนบนอุปกรณ์นี้แล้ว"));
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง"));
    }
  };
  const onPref = async (next: { replies: boolean; announcements: boolean }) => {
    try {
      await push.savePrefs(next);
    } catch {
      toast.error(t("บันทึกการตั้งค่าไม่สำเร็จ"));
    }
  };
  const onAdminAlerts = async (next: boolean) => {
    try {
      await push.saveAdminAlerts(next);
    } catch {
      toast.error(t("บันทึกการตั้งค่าไม่สำเร็จ"));
    }
  };
  const canToggle = push.support === "ready" || push.enabled;

  return (
    <Section title={t("การแจ้งเตือน")}>
      <SettingRow
        title={t("แจ้งเตือนบนอุปกรณ์นี้")}
        description={note ?? t("รับแจ้งเตือนแม้ไม่ได้เปิดเว็บอยู่ เปิดแยกทีละอุปกรณ์")}
      >
        <Toggle
          label={t("แจ้งเตือนบนอุปกรณ์นี้")}
          enabled={push.enabled}
          onChange={(on) => void onToggle(on)}
          disabled={!canToggle || push.busy}
          disabledText={push.busy ? "…" : t("ใช้ไม่ได้")}
        />
      </SettingRow>
      {push.enabled && push.prefs && (
        <>
          <SettingRow title={t("มีคนตอบหรือกล่าวถึงคุณ")} description={t("เมื่อมีคนตอบกลับหรือแท็กชื่อคุณในคอมเมนต์")}>
            <Toggle
              label={t("มีคนตอบหรือกล่าวถึงคุณ")}
              enabled={push.prefs.replies}
              onChange={(replies) => void onPref({ replies, announcements: push.prefs!.announcements })}
            />
          </SettingRow>
          <SettingRow title={t("ประกาศจาก RoV LAB")} description={t("ข่าวสำคัญ เช่น แพตช์ใหม่หรือกิจกรรม (ไม่บ่อย)")}>
            <Toggle
              label={t("ประกาศจาก RoV LAB")}
              enabled={push.prefs.announcements}
              onChange={(announcements) => void onPref({ replies: push.prefs!.replies, announcements })}
            />
          </SettingRow>
          {/* Admins only: the server returns adminAlerts only when is_admin(), so everyone else never sees this row. */}
          {push.prefs.adminAlerts !== undefined && (
            <SettingRow
              title={t("แจ้งเตือนงานแอดมิน")}
              description={t("เมื่อมีรายงานคอมเมนต์หรือ Community คำขอ Verified Rank หรือข้อความติดต่อใหม่ (เฉพาะแอดมิน ปิดไว้ก่อน และส่งไม่เกิน 1 ครั้งต่อประเภทใน 10 นาที)")}
            >
              <Toggle
                label={t("แจ้งเตือนงานแอดมิน")}
                enabled={push.prefs.adminAlerts}
                onChange={(next) => void onAdminAlerts(next)}
              />
            </SettingRow>
          )}
        </>
      )}
    </Section>
  );
}

export function Settings() {
  const toast = useToast();
  const [seasonalEventsEnabled, setSeasonalEventsEnabledState] = useState(readSeasonalEventsEnabled);
  const [reducedMotionEnabled, setReducedMotionEnabledState] = useState(readReducedMotionEnabled);
  const [soundEnabled, setSoundEnabledState] = useState(readSoundEnabled);
  const [activitySoundsEnabled, setActivitySoundsEnabledState] = useState(readActivitySoundsEnabled);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readThemeMode);

  // setThemeMode (here or anywhere else) applies the theme and fires THEME_CHANGE_EVENT; the chips follow it.
  useEffect(() => {
    const sync = () => setThemeModeState(readThemeMode());
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  const handleSeasonalEventsChange = (enabled: boolean) => {
    setSeasonalEventsEnabledState(enabled);
    setSeasonalEventsEnabled(enabled);
  };

  const handleSoundChange = (enabled: boolean) => {
    setSoundEnabledState(enabled);
    setSoundEnabled(enabled);
  };

  const handleActivitySoundsChange = (enabled: boolean) => {
    setActivitySoundsEnabledState(enabled);
    setActivitySoundsEnabled(enabled);
  };

  const handleReducedMotionChange = (enabled: boolean) => {
    setReducedMotionEnabledState(enabled);
    setReducedMotionEnabled(enabled);
  };

  const handleReset = () => {
    try {
      resetSettings();
      setSeasonalEventsEnabledState(true);
      setReducedMotionEnabledState(false);
      setSoundEnabledState(true);
      setActivitySoundsEnabledState(true);
      setThemeModeState("system");
      setResetDialogOpen(false);
      toast.success(t("คืนค่าการตั้งค่าเริ่มต้นแล้ว"));
    } catch {
      toast.error(t("คืนค่าการตั้งค่าไม่สำเร็จ"));
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-7 pb-8">
      <header className="space-y-2">
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">
          {t("ตั้งค่า")}</h1>
        <p className="text-sm leading-relaxed text-text-muted">
          {t("ปรับการใช้งาน RoV LAB ให้เหมาะกับคุณ")}</p>
      </header>

      <Section title={t("ประสบการณ์ใช้งาน")}>
        <SettingRow
          title={t("กิจกรรมตามฤดูกาล")}
          description={t("แสดงกิจกรรมพิเศษในช่วงเทศกาล เช่น ลอยกระทง")}
        >
          <Toggle label={t("กิจกรรมตามฤดูกาล")} enabled={seasonalEventsEnabled} onChange={handleSeasonalEventsChange} />
        </SettingRow>
      </Section>

      <PushSection />

      <Section title={t("เสียง")}>
        <SettingRow title={t("เปิดใช้งานเสียง")} description={t("อนุญาตให้ RoV LAB เล่นเสียงทั้งหมด")}>
          <Toggle label={t("เปิดใช้งานเสียง")} enabled={soundEnabled} onChange={handleSoundChange} />
        </SettingRow>
        <SettingRow title={t("เสียงกิจกรรม")} description={t("ควบคุมเสียงประกอบในกิจกรรมตามฤดูกาล เช่น เสียงพลุ")}>
          <Toggle label={t("เสียงกิจกรรม")} enabled={activitySoundsEnabled} onChange={handleActivitySoundsChange} />
        </SettingRow>
      </Section>

      <Section title={t("การเคลื่อนไหว")}>
        <SettingRow
          title={t("ลดการเคลื่อนไหว")}
          description={t("ลดแอนิเมชันและเอฟเฟกต์ที่ไม่จำเป็นทั่วทั้งแอป")}
        >
          <Toggle label={t("ลดการเคลื่อนไหว")} enabled={reducedMotionEnabled} onChange={handleReducedMotionChange} />
        </SettingRow>
      </Section>

      <Section title={t("ธีม")}>
        <SettingRow title={t("ธีมของแอป")} description={t("ตามระบบจะเปลี่ยนตามโหมดมืด/สว่างของเครื่อง")}>
          <SegmentedControl
            label={t("ธีมของแอป")}
            value={themeMode}
            onChange={setThemeMode}
            options={[
              { value: "system", label: t("ตามระบบ") },
              { value: "dark", label: t("มืด") },
              { value: "light", label: t("สว่าง") },
            ]}
          />
        </SettingRow>
      </Section>

      <Section title={t("ภาษา")}>
        <SettingRow
          title={t("ภาษาที่ใช้แสดง")}
          description={t("ชื่อฮีโร่และไอเทมเป็นชื่ออังกฤษในเกมเสมอ ข้อมูลเกมยังเป็นภาษาไทย")}
        >
          <div translate="no" className="shrink-0">
            <SegmentedControl
              label={t("ภาษาที่ใช้แสดง")}
              value={lang}
              onChange={setLang}
              options={[
                { value: "th", label: "ไทย" }, // i18n-ignore: each language named in itself
                { value: "en", label: "English" },
              ]}
            />
          </div>
        </SettingRow>
      </Section>

      <Section title={t("อื่น ๆ")}>
        <SettingRow
          title={t("คืนค่าการตั้งค่าเริ่มต้น")}
          description={t("คืนค่าตัวเลือกที่ปรับไว้กลับเป็นค่าเริ่มต้นของ RoV LAB")}
        >
          <Button
            variant="outline"
            size="sm"
            onClick={() => setResetDialogOpen(true)}
            className="min-h-10 gap-2"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("คืนค่าเริ่มต้น")}</Button>
        </SettingRow>
      </Section>

      <Dialog.Root open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[111] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-bg-surface p-5 shadow-2xl focus:outline-none sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-loss/10 text-loss">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <Dialog.Title className="text-base font-semibold text-text">
                  {t("คืนค่าการตั้งค่าเริ่มต้น?")}</Dialog.Title>
                <Dialog.Description className="mt-2 text-sm leading-relaxed text-text-muted">
                  {t("การตั้งค่าที่คุณปรับไว้จะถูกคืนเป็นค่าเริ่มต้นทั้งหมด และไม่สามารถย้อนกลับได้")}</Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label={t("ปิดหน้าต่าง")}
                  className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-bg-raised hover:text-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setResetDialogOpen(false)}>
                {t("ยกเลิก")}</Button>
              <Button variant="destructive" onClick={handleReset}>
                {t("ยืนยันคืนค่า")}</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
