// Menu button -> popup: a counter that goes up on every "open" so the popup (mounted once in AppShell) can react.
// No runtime imports.

let requests = 0;
const listeners = new Set<() => void>();

export function openWhatsNew(): void {
  requests += 1;
  for (const l of [...listeners]) l();
}

export function getWhatsNewRequests(): number {
  return requests;
}

export function subscribeWhatsNewRequests(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
