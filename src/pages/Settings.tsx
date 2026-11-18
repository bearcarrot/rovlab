import { useState } from "react";
import {
  readReducedMotionEnabled,
  readSeasonalEventsEnabled,
  readThemePreference,
  resetSettings,
  setReducedMotionEnabled,
  setSeasonalEventsEnabled,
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
    <div className={`flex min-h-[76px] items-center justify-between gap-4 py-4 ${disabled ? "opacity-50" : ""}`}>
      <div className="min-w-0">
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
  const [seasonalEventsEnabled, setSeasonalEventsEnabledState] = useState(readSeasonalEventsEnabled);
  const [reducedMotionEnabled, setReducedMotionEnabledState] = useState(readReducedMotionEnabled);
  const [theme, setTheme] = useState<ThemePreference>(readThemePreference);
  const [resetNotice, setResetNotice] = useState(false);

  const handleSeasonalEventsChange = (enabled: boolean) => {
    setSeasonalEventsEnabledState(enabled);
    setSeasonalEventsEnabled(enabled);
  };

  const handleReducedMotionChange = (enabled: boolean) => {
    setReducedMotionEnabledState(enabled);
    setReducedMotionEnabled(enabled);
  };

  const handleReset = () => {
    resetSettings();
    setSeasonalEventsEnabledState(true);
    setReducedMotionEnabledState(false);
    setTheme("dark");
    setResetNotice(true);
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
        <SettingRow title="กิจกรรมตามฤดูกาล">
          <Toggle label="กิจกรรมตามฤดูกาล" enabled={seasonalEventsEnabled} onChange={handleSeasonalEventsChange} />
        </SettingRow>
      </Section>

      <Section title="เสียง">
        <SettingRow title="เปิดใช้งานเสียง" description="ยังไม่มีระบบเสียงในแอปให้ควบคุม" disabled>
          <Toggle label="เปิดใช้งานเสียง" enabled={false} disabled />
        </SettingRow>
        <SettingRow title="เสียงกิจกรรม" description="จะเปิดให้ตั้งค่าเมื่อมีกิจกรรมที่รองรับเสียง" disabled>
          <Toggle label="เสียงกิจกรรม" enabled={false} disabled />
        </SettingRow>
      </Section>

      <Section title="การเคลื่อนไหว">
        <SettingRow title="ลดการเคลื่อนไหว" description="ลดแอนิเมชันและเอฟเฟกต์การเคลื่อนไหวทั่วทั้งแอป">
          <Toggle label="ลดการเคลื่อนไหว" enabled={reducedMotionEnabled} onChange={handleReducedMotionChange} />
        </SettingRow>
      </Section>

      <Section title="การแสดงผล">
        <SettingRow title="ธีม" description="ขณะนี้รองรับเฉพาะธีมมืด">
          <div className="flex shrink-0 items-center gap-1 rounded-lg bg-bg-raised p-1">
            {(["dark", "light", "system"] as const).map((option) => {
              const selected = theme === option;
              const disabled = option !== "dark";
              const labels = { dark: "มืด", light: "สว่าง", system: "ตามระบบ" };
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => {
                    setTheme(option);
                  }}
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
        <SettingRow title="คืนค่าการตั้งค่าเริ่มต้น" description="คืนค่าตัวเลือกทั้งหมดกลับเป็นค่าเริ่มต้น">
          <button
            type="button"
            onClick={handleReset}
            className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-medium text-text transition-colors hover:bg-bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            คืนค่าเริ่มต้น
          </button>
        </SettingRow>
        {resetNotice && (
          <p role="status" className="pb-3 text-xs text-accent">
            คืนค่าการตั้งค่าเริ่มต้นแล้ว
          </p>
        )}
      </Section>
    </main>
  );
}
