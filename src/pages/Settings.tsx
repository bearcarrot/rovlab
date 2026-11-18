import { useState } from "react";
import { readSeasonalEventsEnabled, setSeasonalEventsEnabled } from "@/features/settings/preferences";

export function Settings() {
  const [seasonalEventsEnabled, setSeasonalEventsEnabledState] = useState(readSeasonalEventsEnabled);

  const handleSeasonalEventsChange = (enabled: boolean) => {
    setSeasonalEventsEnabledState(enabled);
    setSeasonalEventsEnabled(enabled);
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

      <section className="space-y-2">
        <h2 className="px-1 text-xs font-semibold tracking-wide text-text-muted">
          ประสบการณ์ใช้งาน
        </h2>

        <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
          <div className="flex min-h-[76px] items-center justify-between gap-4 px-4 py-4 sm:px-5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">กิจกรรมตามฤดูกาล</p>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span
                className={`min-w-7 text-right text-xs font-medium ${seasonalEventsEnabled ? "text-accent" : "text-text-muted"}`}
                aria-hidden="true"
              >
                {seasonalEventsEnabled ? "เปิด" : "ปิด"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={seasonalEventsEnabled}
                aria-label="กิจกรรมตามฤดูกาล"
                onClick={() => handleSeasonalEventsChange(!seasonalEventsEnabled)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface ${seasonalEventsEnabled ? "bg-accent" : "bg-bg-raised"}`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${seasonalEventsEnabled ? "translate-x-6" : "translate-x-1"}`}
                />
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
