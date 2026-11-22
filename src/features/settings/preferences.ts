const SETTINGS_EVENT = "rovlab:settings-change";
export const THEME_CHANGE_EVENT = "rovlab:theme-change";
const SEASONAL_EVENTS_KEY = "rovlab:settings:seasonal-events";
const REDUCED_MOTION_KEY = "rovlab:settings:reduced-motion";
const SOUND_ENABLED_KEY = "rovlab:settings:sound-enabled";
const ACTIVITY_SOUNDS_KEY = "rovlab:settings:activity-sounds";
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

export function readSoundEnabled(): boolean {
  return readBoolean(SOUND_ENABLED_KEY, true);
}

export function setSoundEnabled(enabled: boolean): void {
  writePreference(SOUND_ENABLED_KEY, String(enabled));
}

export function readActivitySoundsEnabled(): boolean {
  return readBoolean(ACTIVITY_SOUNDS_KEY, true);
}

export function setActivitySoundsEnabled(enabled: boolean): void {
  writePreference(ACTIVITY_SOUNDS_KEY, String(enabled));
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

export type ThemePreference = "dark";

export function readThemePreference(): ThemePreference {
  // Migrate legacy "light" and "system" values to the supported dark-only theme.
  try {
    if (window.localStorage.getItem(THEME_KEY) !== "dark") window.localStorage.setItem(THEME_KEY, "dark");
  } catch {
    // Storage may be unavailable; the app still renders in dark mode.
  }
  return "dark";
}

function applyThemePreference(_theme: ThemePreference): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = "dark";
  document.documentElement.classList.add("dark");
  document.documentElement.style.colorScheme = "dark";
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = "#0A0B0E";
}

export function syncThemePreference(): void {
  // Always migrate legacy browser preferences and enforce the single supported Dark theme.
  applyThemePreference(readThemePreference());
  if (typeof window !== "undefined") window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function setThemePreference(_theme: ThemePreference): void {
  writePreference(THEME_KEY, "dark");
  applyThemePreference("dark");
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

export function resetSettings(): void {
  try {
    window.localStorage.removeItem(SEASONAL_EVENTS_KEY);
    window.localStorage.removeItem(REDUCED_MOTION_KEY);
    window.localStorage.removeItem(SOUND_ENABLED_KEY);
    window.localStorage.removeItem(ACTIVITY_SOUNDS_KEY);
    window.localStorage.removeItem(THEME_KEY);
  } catch {
    // Defaults are also applied to the current session below.
  }
  syncReducedMotionPreference();
  syncThemePreference();
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}
