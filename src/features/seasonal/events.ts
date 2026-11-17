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

// 2026 Loy Krathong: 24 Nov 2026, full-day event in Thailand.
export const SEASONAL_EVENTS: readonly SeasonalEventDefinition[] = [
  {
    id: "loy-krathong",
    mode: "ambient",
    startAt: Date.parse("2026-11-23T17:00:00.000Z"),
    endAt: Date.parse("2026-11-24T17:00:00.000Z"),
    priority: 10,
  },
  {
    id: "christmas",
    mode: "ambient",
    startAt: Date.parse("2026-12-23T17:00:00.000Z"),
    endAt: Date.parse("2026-12-26T17:00:00.000Z"),
    priority: 20,
  },
  {
    id: "new-year",
    mode: "everyone",
    startAt: Date.parse("2026-12-31T16:59:50.000Z"),
    endAt: Date.parse("2026-12-31T17:05:00.000Z"),
    priority: 100,
  },
] as const;

export function getActiveSeasonalEvents(now: number = Date.now()): SeasonalEventDefinition[] {
  if (!Number.isFinite(now)) return [];
  return SEASONAL_EVENTS
    .filter((event) => now >= event.startAt && now < event.endAt)
    .sort((a, b) => b.priority - a.priority);
}

export function getTopSeasonalEvent(now: number = Date.now()): SeasonalEventDefinition | null {
  return getActiveSeasonalEvents(now)[0] ?? null;
}

export function isSeasonalEventActive(id: SeasonalEventId, now: number = Date.now()): boolean {
  return SEASONAL_EVENTS.some((event) => event.id === id && now >= event.startAt && now < event.endAt);
}
