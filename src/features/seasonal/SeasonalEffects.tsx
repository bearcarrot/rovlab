import { useEffect, useState } from "react";
import { getActiveSeasonalEvents, getSeasonalEventSchedule, type SeasonalEventId } from "@/features/seasonal/events";
import { LoyKrathongEvent } from "@/features/seasonal/LoyKrathongEvent";
import { ChristmasEvent } from "@/features/seasonal/ChristmasEvent";
import { NewYearEvent } from "@/features/seasonal/NewYearEvent";
import { readSeasonalEventsEnabled } from "@/features/settings/preferences";

// One page-wide scheduler. It wakes only at the next event boundary; no polling or network requests.
function getSeasonalPreview(): SeasonalEventId | null {
  if (typeof window === "undefined") return null;
  const host = window.location.hostname;
  const previewHost = host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app");
  if (!previewHost) return null;
  const requested = new URLSearchParams(window.location.search).get("seasonalPreview");
  return requested === "loy-krathong" || requested === "christmas" || requested === "new-year" ? requested : null;
}

function readActiveEvents(): Set<SeasonalEventId> {
  const active = new Set(getActiveSeasonalEvents().map((event) => event.id));
  const preview = getSeasonalPreview();
  if (preview) active.add(preview);
  return active;
}

export function SeasonalEffects() {
  const [activeEvents, setActiveEvents] = useState<Set<SeasonalEventId>>(readActiveEvents);
  const [enabled, setEnabled] = useState(readSeasonalEventsEnabled);

  useEffect(() => {
    const syncPreference = () => {
      const nextEnabled = readSeasonalEventsEnabled();
      setEnabled(nextEnabled);
      if (nextEnabled) setActiveEvents(readActiveEvents());
    };
    window.addEventListener("rovlab:settings-change", syncPreference);
    return () => window.removeEventListener("rovlab:settings-change", syncPreference);
  }, []);

  useEffect(() => {
    if (getSeasonalPreview()) return;
    let timer: number | undefined;

    const scheduleNextBoundary = () => {
      const now = Date.now();
      const bangkokYear = new Date(now + 7 * 60 * 60 * 1000).getUTCFullYear();
      const nextBoundary = getSeasonalEventSchedule(bangkokYear - 1, bangkokYear + 2)
        .flatMap((event) => [event.startAt, event.endAt])
        .filter((timestamp) => timestamp > now)
        .sort((a, b) => a - b)[0];

      if (nextBoundary === undefined) return;
      timer = window.setTimeout(() => {
        setActiveEvents(readActiveEvents());
        scheduleNextBoundary();
      }, Math.max(0, nextBoundary - now + 50));
    };

    scheduleNextBoundary();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  return enabled ? (
    <>
      <LoyKrathongEvent active={activeEvents.has("loy-krathong")} />
      <ChristmasEvent active={activeEvents.has("christmas")} />
      <NewYearEvent active={activeEvents.has("new-year")} preview={getSeasonalPreview() === "new-year"} />
    </>
  ) : null;
}
