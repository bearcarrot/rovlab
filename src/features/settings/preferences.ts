const SEASONAL_EVENTS_KEY = "rovlab:settings:seasonal-events";

export function readSeasonalEventsEnabled(): boolean {
  try {
    return window.localStorage.getItem(SEASONAL_EVENTS_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setSeasonalEventsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SEASONAL_EVENTS_KEY, String(enabled));
  } catch {
    // The preference remains available for the current app session even if storage is blocked.
  }
  window.dispatchEvent(new Event("rovlab:settings-change"));
}
