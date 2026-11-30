const SETTINGS_EVENT = "rovlab:settings-change";
export const THEME_CHANGE_EVENT = "rovlab:theme-change";
const SEASONAL_EVENTS_KEY = "rovlab:settings:seasonal-events";
const REDUCED_MOTION_KEY = "rovlab:settings:reduced-motion";
const SOUND_ENABLED_KEY = "rovlab:settings:sound-enabled";
const ACTIVITY_SOUNDS_KEY = "rovlab:settings:activity-sounds";
// Legacy V1.1.2 dark-lock key: no longer read, only removed by Reset.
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

// Theme (spec docs/superpowers/specs/2026-11-30-light-theme-design.md §6). index.html runs the same rules before first paint.
export type ThemeMode = "system" | "dark" | "light";
export type ResolvedTheme = "dark" | "light";
export const THEME_MODE_KEY = "rovlab:settings:theme-mode";
const THEME_COLORS: Record<ResolvedTheme, string> = { dark: "#0A0B0E", light: "#F2F4F7" };
const LIGHT_QUERY = "(prefers-color-scheme: light)";

export function resolveTheme(mode: ThemeMode, prefersLight: boolean): ResolvedTheme {
  if (mode === "dark" || mode === "light") return mode;
  return prefersLight ? "light" : "dark";
}

export function themeColor(theme: ResolvedTheme): string {
  return THEME_COLORS[theme];
}

// The old key (rovlab:settings:theme) is not read: the V1.1.2 dark lock wrote "dark" into it for every visitor.
export function readThemeMode(): ThemeMode {
  try {
    const value = window.localStorage.getItem(THEME_MODE_KEY);
    return value === "dark" || value === "light" ? value : "system";
  } catch {
    return "system";
  }
}

function lightQuery(): MediaQueryList | null {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(LIGHT_QUERY) : null;
  } catch {
    return null;
  }
}

export function currentTheme(): ResolvedTheme {
  return resolveTheme(readThemeMode(), lightQuery()?.matches ?? false);
}

function applyTheme(theme: ResolvedTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[theme];
  if (typeof window !== "undefined") window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

// While the mode is "system", follow the device when it switches (one listener per media query object).
let watched: MediaQueryList | null = null;
function watchSystemTheme(): void {
  const mql = lightQuery();
  if (!mql || mql === watched) return;
  watched = mql;
  mql.addEventListener("change", (e) => {
    if (readThemeMode() === "system") applyTheme(e.matches ? "light" : "dark");
  });
}

export function syncThemePreference(): void {
  applyTheme(currentTheme());
  watchSystemTheme();
}

export function setThemeMode(mode: ThemeMode): void {
  writePreference(THEME_MODE_KEY, mode);
  applyTheme(resolveTheme(mode, lightQuery()?.matches ?? false));
  watchSystemTheme();
}

export function resetSettings(): void {
  try {
    window.localStorage.removeItem(SEASONAL_EVENTS_KEY);
    window.localStorage.removeItem(REDUCED_MOTION_KEY);
    window.localStorage.removeItem(SOUND_ENABLED_KEY);
    window.localStorage.removeItem(ACTIVITY_SOUNDS_KEY);
    window.localStorage.removeItem(THEME_KEY);
    window.localStorage.removeItem(THEME_MODE_KEY);
  } catch {
    // Defaults are also applied to the current session below.
  }
  syncReducedMotionPreference();
  syncThemePreference();
  window.dispatchEvent(new Event(SETTINGS_EVENT));
}
