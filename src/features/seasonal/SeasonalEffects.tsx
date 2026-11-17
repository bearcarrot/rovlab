import { useEffect, useState } from "react";
import { getActiveSeasonalEvents, SEASONAL_EVENTS, type SeasonalEventId } from "@/features/seasonal/events";
import { LoyKrathongEvent } from "@/features/seasonal/LoyKrathongEvent";

// One page-wide scheduler. It wakes only at the next event boundary; no polling or network requests.
function isLoyKrathongPreview(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  const previewHost = host === "localhost" || host === "127.0.0.1" || host.endsWith(".vercel.app");
  return previewHost && new URLSearchParams(window.location.search).get("seasonalPreview") === "loy-krathong";
}

function readActiveEvents(): Set<SeasonalEventId> {
  const active = new Set(getActiveSeasonalEvents().map((event) => event.id));
  if (isLoyKrathongPreview()) active.add("loy-krathong");
  return active;
}

export function SeasonalEffects() {
  const [activeEvents, setActiveEvents] = useState<Set<SeasonalEventId>>(readActiveEvents);

  useEffect(() => {
    if (isLoyKrathongPreview()) return;
    let timer: number | undefined;

    const scheduleNextBoundary = () => {
      const now = Date.now();
      const nextBoundary = SEASONAL_EVENTS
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

  // Priority order is provided by getActiveSeasonalEvents; higher-priority events
  // (New Year) can take visual focus while lower-priority ambience remains active.
  return <LoyKrathongEvent active={activeEvents.has("loy-krathong")} />;
}
