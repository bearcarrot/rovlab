import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  readActivitySoundsEnabled,
  readReducedMotionEnabled,
  readSoundEnabled,
  readSeasonalEventsEnabled,
  readThemePreference,
  resetSettings,
  setActivitySoundsEnabled,
  setReducedMotionEnabled,
  setSoundEnabled,
  setSeasonalEventsEnabled,
  setThemePreference,
  type ThemePreference,
} from "@/features/settings/preferences";

function Toggle({
  label,
  enabled,
  onChange,
  disabled = false,
}: {
  label: string;
  enabled: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <span
        className={`min-w-7 text-right text-xs font-medium ${disabled ? "text-text-muted" : enabled ? "text-accent" : "text-text-muted"}`}
        aria-hidden="true"
      >
        {disabled ? "เร็ว ๆ นี้" : enabled ? "เปิด" : "ปิด"}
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

export function Settings() {
  const toast = useToast();
  const [seasonalEventsEnabled, setSeasonalEventsEnabledState] = useState(readSeasonalEventsEnabled);
  const [reducedMotionEnabled, setReducedMotionEnabledState] = useState(readReducedMotionEnabled);
  const [soundEnabled, setSoundEnabledState] = useState(readSoundEnabled);
  const [activitySoundsEnabled, setActivitySoundsEnabledState] = useState(readActivitySoundsEnabled);
  const [theme, setThemeState] = useState<ThemePreference>(readThemePreference);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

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

  const handleThemeChange = (next: ThemePreference) => {
    setThemeState(next);
    setThemePreference(next);
  };

  const handleReset = () => {
    try {
      resetSettings();
      setSeasonalEventsEnabledState(true);
      setReducedMotionEnabledState(false);
      setSoundEnabledState(true);
      setActivitySoundsEnabledState(true);
      setThemeState(readThemePreference());
      setResetDialogOpen(false);
      toast.success("คืนค่าการตั้งค่าเริ่มต้นแล้ว");
    } catch {
      toast.error("คืนค่าการตั้งค่าไม่สำเร็จ");
    }
  };

  return (
    <main className="mx-auto w-full max-w-3xl space-y-7 pb-8">
      <header className="space-y-2">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-text sm:text-3xl">
          ตั้งค่า
        </h1>
        <p className="text-sm leading-relaxed text-text-muted">
          ปรับการใช้งาน RoV LAB ให้เหมาะกับคุณ
        </p>
      </header>

      <Section title="ประสบการณ์ใช้งาน">
        <SettingRow
          title="กิจกรรมตามฤดูกาล"
          description="แสดงกิจกรรมพิเศษในช่วงเทศกาล เช่น ลอยกระทง"
        >
          <Toggle label="กิจกรรมตามฤดูกาล" enabled={seasonalEventsEnabled} onChange={handleSeasonalEventsChange} />
        </SettingRow>
      </Section>

      <Section title="เสียง">
        <SettingRow title="เปิดใช้งานเสียง" description="อนุญาตให้ RoV LAB เล่นเสียงทั้งหมด">
          <Toggle label="เปิดใช้งานเสียง" enabled={soundEnabled} onChange={handleSoundChange} />
        </SettingRow>
        <SettingRow title="เสียงกิจกรรม" description="ควบคุมเสียงประกอบในกิจกรรมตามฤดูกาล เช่น เสียงพลุ">
          <Toggle label="เสียงกิจกรรม" enabled={activitySoundsEnabled} onChange={handleActivitySoundsChange} />
        </SettingRow>
      </Section>

      <Section title="การเคลื่อนไหว">
        <SettingRow
          title="ลดการเคลื่อนไหว"
          description="ลดแอนิเมชันและเอฟเฟกต์ที่ไม่จำเป็นทั่วทั้งแอป"
        >
          <Toggle label="ลดการเคลื่อนไหว" enabled={reducedMotionEnabled} onChange={handleReducedMotionChange} />
        </SettingRow>
      </Section>

      <Section title="การแสดงผล">
        <SettingRow title="ธีม" description="เลือกธีมมืด ธีมสว่าง หรือให้เปลี่ยนตามการตั้งค่าของอุปกรณ์">
          <div className="flex shrink-0 items-center gap-1 rounded-lg bg-bg-raised p-1">
            {(["dark", "light", "system"] as const).map((option) => {
              const selected = theme === option;
              const disabled = false;
              const labels = { dark: "มืด", light: "สว่าง", system: "ตามระบบ" };
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => handleThemeChange(option)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${selected ? "bg-accent text-black" : "text-text-muted hover:text-text"}`}
                >
                  {labels[option]}
                </button>
              );
            })}
          </div>
        </SettingRow>
      </Section>

      <Section title="อื่น ๆ">
        <SettingRow
          title="คืนค่าการตั้งค่าเริ่มต้น"
          description="คืนค่าตัวเลือกที่ปรับไว้กลับเป็นค่าเริ่มต้นของ RoV LAB"
        >
          <Button
            variant="outline"
            size="sm"
            onClick={() => setResetDialogOpen(true)}
            className="min-h-10 gap-2"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            คืนค่าเริ่มต้น
          </Button>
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
                  คืนค่าการตั้งค่าเริ่มต้น?
                </Dialog.Title>
                <Dialog.Description className="mt-2 text-sm leading-relaxed text-text-muted">
                  การตั้งค่าที่คุณปรับไว้จะถูกคืนเป็นค่าเริ่มต้นทั้งหมด และไม่สามารถย้อนกลับได้
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="ปิดหน้าต่าง"
                  className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-bg-raised hover:text-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => setResetDialogOpen(false)}>
                ยกเลิก
              </Button>
              <Button variant="destructive" onClick={handleReset}>
                ยืนยันคืนค่า
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </main>
  );
}
