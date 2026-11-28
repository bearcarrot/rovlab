import { hasPriorVisit, storageKeys, type StorageLike } from "./decide";

// Snapshot taken at module evaluation: src/main.tsx imports this first, before anything in the app can write storage,
// so "has this browser used RoV LAB before?" is answered from what existed when the page opened.
// Only imports ./decide (no runtime deps) to keep that ordering guarantee.

function browserStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // reading window.localStorage itself can throw when storage is blocked
  }
}

export const whatsNewStorage: StorageLike | null = browserStorage();
export const PRIOR_VISIT: boolean = hasPriorVisit(storageKeys(whatsNewStorage) ?? []);
