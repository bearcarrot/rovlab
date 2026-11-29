// Lets other on-load popups ("มีอะไรใหม่") wait until the announcement popup has decided and is closed, so two dialogs
// never stack. Busy from page load until AnnouncementPopup reports otherwise. If announcements never finish loading
// (fetch error), the gate stays shut for that visit: the waiting popup simply tries again next visit.
// No runtime imports.

let busy = true;
const listeners = new Set<() => void>();

export function setAnnouncementPopupBusy(next: boolean): void {
  if (next === busy) return;
  busy = next;
  for (const l of [...listeners]) l();
}

export function isAnnouncementPopupBusy(): boolean {
  return busy;
}

export function subscribeAnnouncementPopupBusy(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
