import type { Release } from "./releases";

// "มีอะไรใหม่": pure decision logic + storage helpers (docs/superpowers/specs/2026-11-28-whats-new-design.md).
// No runtime imports, no network: the notes ship in the bundle and "seen" lives in localStorage only.

export const SEEN_KEY = "rovlab:whats-new:seen:v1";
// rovlab:settings:theme was written by index.html on every visit until 1.5.0 (the dark lock), so it is not evidence of an
// earlier visit. The 1.5.0 theme-mode key is only written when someone picks a theme, which is a real visit.
// The language key is written when someone taps TH/EN, which reloads the page: it must not turn a first visit into a "prior" one.
const IGNORED_KEYS = new Set([SEEN_KEY, "rovlab:settings:theme", "rovlab:settings:lang"]);

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  readonly length: number;
  key(index: number): string | null;
};

const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/** True when the browser already holds RoV LAB data (filters, caches, dismissals) or a Supabase session. */
export function hasPriorVisit(keys: Iterable<string>): boolean {
  for (const k of keys) if (!IGNORED_KEYS.has(k) && (k.startsWith("rovlab") || k.startsWith("sb-"))) return true;
  return false;
}

/** Drops items hidden in the Google Play app (donation copy) and releases left with nothing to say. */
export function visibleReleases(releases: Release[], androidApp: boolean): Release[] {
  return releases
    .map((r) => (androidApp ? { ...r, items: r.items.filter((i) => !i.hideInAndroidApp) } : r))
    .filter((r) => r.items.length > 0);
}

/**
 * Releases the automatic popup should show. `seen`: the stored version, `null` = nothing stored,
 * `undefined` = storage unavailable (show nothing: it could not remember, so it would pop up on every visit).
 */
export function releasesToShow(opts: {
  releases: Release[];
  seen: string | null | undefined;
  priorVisit: boolean;
  androidApp: boolean;
}): Release[] {
  const { releases, seen, priorVisit, androidApp } = opts;
  const current = releases[0];
  if (!current || seen === undefined) return [];
  const seenVersion = seen !== null && VERSION_RE.test(seen) ? seen : null;
  if (seenVersion === null) {
    // Nothing stored: someone who used the site before this feature gets the current release; a first visit gets nothing.
    return priorVisit ? visibleReleases([current], androidApp) : [];
  }
  if (compareVersions(current.version, seenVersion) <= 0) return [];
  return visibleReleases(
    releases.filter((r) => compareVersions(r.version, seenVersion) > 0),
    androidApp,
  );
}

/** Version to store after deciding, or null to leave storage alone (unavailable, unchanged, or newer after a rollback). */
export function seenAfter(seen: string | null | undefined, current: string): string | null {
  if (seen === undefined) return null;
  if (seen !== null && VERSION_RE.test(seen) && compareVersions(seen, current) >= 0) return null;
  return current;
}

export function readSeen(storage: StorageLike | null): string | null | undefined {
  if (storage === null) return undefined;
  try {
    return storage.getItem(SEEN_KEY);
  } catch {
    return undefined;
  }
}

export function writeSeen(storage: StorageLike | null, version: string): boolean {
  if (storage === null) return false;
  try {
    storage.setItem(SEEN_KEY, version);
    return true;
  } catch {
    return false;
  }
}

export function storageKeys(storage: StorageLike | null): string[] | null {
  if (storage === null) return null;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k !== null) keys.push(k);
    }
    return keys;
  } catch {
    return null;
  }
}
