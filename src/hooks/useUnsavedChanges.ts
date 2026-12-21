import { useEffect, useSyncExternalStore } from "react";

const dirtyEditors = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Register an editor while it contains changes that have not been saved. */
export function useUnsavedChanges(id: string, dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    dirtyEditors.add(id);
    emit();
    return () => {
      dirtyEditors.delete(id);
      emit();
    };
  }, [id, dirty]);
}

/** Shared snapshot consumed by the app-level React Router blocker. */
export function useHasUnsavedChanges() {
  return useSyncExternalStore(subscribe, () => dirtyEditors.size > 0, () => false);
}
