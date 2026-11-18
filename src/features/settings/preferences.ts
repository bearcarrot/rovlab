const SETTINGS_EVENT = "rovlab:settings-change";
const SEASONAL_EVENTS_KEY = "rovlab:settings:seasonal-events";
const REDUCED_MOTION_KEY = "rovlab:settings:reduced-motion";
const THEME_KEY = "rovlab:settings:theme";

function readBoolean(key: string, fallback: boolean): boolean {
  try {
    const value = window.localStorage.getItem(key);
    return value === null ? fallback : value === "true";
  } catch {
    return fallback;
  }
}

function writePreference(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the current session usable when browser storage is unavailable.
  }
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}

export function readSeasonalEventsEnabled(): boolean {
  return readBoolean(SEASONAL_EVENTS_KEY, true);
}

export function setSeasonalEventsEnabled(enabled: boolean): void {
  writePreference(SEASONAL_EVENTS_KEY, String(enabled));
}

export function readReducedMotionEnabled(): boolean {
  return readBoolean(REDUCED_MOTION_KEY, false);
}

export function syncReducedMotionPreference(): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.reduceMotion = String(readReducedMotionEnabled());
}

export function setReducedMotionEnabled(enabled: boolean): void {
  writePreference(REDUCED_MOTION_KEY, String(enabled));
  if (typeof document !== "undefined") {
    document.documentElement.dataset.reduceMotion = String(enabled);
  }
}

export type ThemePreference = "dark" | "light" | "system";

export function readThemePreference(): ThemePreference {
  // Light and system themes remain unavailable until the app has complete theme tokens.
  return "dark";
}

export function setThemePreference(theme: ThemePreference): void {
  // Only dark is currently supported by the app's global design tokens.
  if (theme !== "dark") return;
  writePreference(THEME_KEY, theme);
}

export function resetSettings(): void {
  try {
    window.localStorage.removeItem(SEASONAL_EVENTS_KEY);
    window.localStorage.removeItem(REDUCED_MOTION_KEY);
    window.localStorage.removeItem(THEME_KEY);
  } catch {
    // Defaults are also applied to the current session below.
  }
  syncReducedMotionPreference();
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}
