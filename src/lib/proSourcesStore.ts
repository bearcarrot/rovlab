import { useSyncExternalStore } from "react";

let version = 0;
const listeners = new Set<() => void>();

export function bumpProSourcesVersion() {
  version += 1;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProSourcesVersion() {
  return useSyncExternalStore(subscribe, () => version, () => version);
}
