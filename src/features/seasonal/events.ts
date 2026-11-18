// Seasonal Events — schedule uses Asia/Bangkok wall-clock boundaries (UTC+7).
// Keep this module pure so dates and event priority can be tested without a browser.
export type SeasonalEventId = "loy-krathong" | "christmas" | "new-year";
export type SeasonalEventMode = "ambient" | "everyone";

export interface SeasonalEventDefinition {
  id: SeasonalEventId;
  mode: SeasonalEventMode;
  startAt: number;
  endAt: number;
  priority: number;
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

function bangkokDate(year: number, month: number, day: number, hour = 0, minute = 0, second = 0): number {
  return Date.UTC(year, month - 1, day, hour, minute, second) - BANGKOK_OFFSET_MS;
}

// Fixed-date events recur every year. Lunar events such as Loy Krathong use
// explicitly confirmed annual dates because their Gregorian date changes.
export function getSeasonalEventSchedule(startYear = 2026, endYear = startYear + 1): SeasonalEventDefinition[] {
  const events: SeasonalEventDefinition[] = [];

  for (let year = startYear; year <= endYear; year += 1) {
    events.push(
      {
        id: "christmas",
        mode: "ambient",
        startAt: bangkokDate(year, 12, 25),
        endAt: bangkokDate(year, 12, 26),
        priority: 20,
      },
      {
        id: "new-year",
        mode: "everyone",
        startAt: bangkokDate(year, 12, 31, 23, 59, 50),
        endAt: bangkokDate(year + 1, 1, 1, 0, 5),
        priority: 100,
      },
    );
  }

  // Confirmed 2026 Loy Krathong date in Thailand: 24 November.
  if (startYear <= 2026 && endYear >= 2026) {
    events.push({
      id: "loy-krathong",
      mode: "ambient",
      startAt: bangkokDate(2026, 11, 24),
      endAt: bangkokDate(2026, 11, 25),
      priority: 10,
    });
  }

  return events.sort((a, b) => a.startAt - b.startAt);
}

// A current-year snapshot retained for simple consumers and documentation.
export const SEASONAL_EVENTS: readonly SeasonalEventDefinition[] = getSeasonalEventSchedule(2026, 2026);

function getBangkokYear(timestamp: number): number {
  return new Date(timestamp + BANGKOK_OFFSET_MS).getUTCFullYear();
}

export function getActiveSeasonalEvents(now: number = Date.now()): SeasonalEventDefinition[] {
  if (!Number.isFinite(now)) return [];
  const year = getBangkokYear(now);
  return getSeasonalEventSchedule(year - 1, year + 1)
    .filter((event) => now >= event.startAt && now < event.endAt)
    .sort((a, b) => b.priority - a.priority);
}

export function getTopSeasonalEvent(now: number = Date.now()): SeasonalEventDefinition | null {
  return getActiveSeasonalEvents(now)[0] ?? null;
}

export function isSeasonalEventActive(id: SeasonalEventId, now: number = Date.now()): boolean {
  return getActiveSeasonalEvents(now).some((event) => event.id === id);
}
