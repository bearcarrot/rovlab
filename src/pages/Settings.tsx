import { useState } from "react";
import { Settings as SettingsIcon, Sparkles } from "lucide-react";
import { readSeasonalEventsEnabled, setSeasonalEventsEnabled } from "@/features/settings/preferences";

export function Settings() {
  const [seasonalEventsEnabled, setSeasonalEventsEnabledState] = useState(readSeasonalEventsEnabled);

  const handleSeasonalEventsChange = (enabled: boolean) => {
    setSeasonalEventsEnabledState(enabled);
    setSeasonalEventsEnabled(enabled);
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 pb-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <SettingsIcon className="h-5 w-5 text-accent" />
          <h1 className="font-display text-xl font-semibold">ตั้งค่า</h1>
        </div>
        <p className="text-sm text-text-muted">ปรับประสบการณ์การใช้งาน RoV LAB</p>
      </div>

      <section className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
          <Sparkles className="h-4 w-4 text-accent" />
          <h2 className="text-sm font-semibold">ประสบการณ์ใช้งาน</h2>
        </div>
        <div className="flex items-center justify-between gap-4 p-4">
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium">กิจกรรมตามฤดูกาล</p>
            <p className="text-xs leading-relaxed text-text-muted">
              แสดงกิจกรรมพิเศษและเอฟเฟกต์ตามเทศกาล เช่น ลอยกระทง คริสต์มาส และปีใหม่
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={seasonalEventsEnabled}
            aria-label="เปิดหรือปิดกิจกรรมตามฤดูกาล"
            onClick={() => handleSeasonalEventsChange(!seasonalEventsEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface ${seasonalEventsEnabled ? "bg-accent" : "bg-bg-raised"}`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${seasonalEventsEnabled ? "translate-x-6" : "translate-x-1"}`}
            />
          </button>
        </div>
      </section>
      <p className="text-xs text-text-faint">การตั้งค่าจะถูกบันทึกไว้ในอุปกรณ์นี้ และไม่ต้องเข้าสู่ระบบ</p>
    </div>
  );
}
