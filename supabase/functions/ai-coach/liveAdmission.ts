// Conservative per-isolate admission guard for the shared Gemini Live project quota.
// This is deliberately local and dependency-free; provider 429 handling remains the cross-isolate safety net.
const WINDOW_MS = 60_000;
const MAX_ESTIMATED_TOKENS_PER_WINDOW = 12_000;
const MAX_IN_FLIGHT = 1;

let windowStartedAt = Date.now();
let estimatedTokens = 0;
let inFlight = 0;

export function estimateLiveTokens(text: string): number {
  // Thai text commonly tokenizes more densely than English; 2 chars/token is a conservative budget estimate.
  return Math.max(2_048, Math.ceil(text.length / 2) + 2_048);
}

export function acquireLiveAdmission(text: string): (() => void) | null {
  const now = Date.now();
  if (now - windowStartedAt >= WINDOW_MS) {
    windowStartedAt = now;
    estimatedTokens = 0;
  }
  const estimate = estimateLiveTokens(text);
  if (inFlight >= MAX_IN_FLIGHT || estimatedTokens + estimate > MAX_ESTIMATED_TOKENS_PER_WINDOW) return null;
  inFlight++;
  estimatedTokens += estimate;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    inFlight = Math.max(0, inFlight - 1);
  };
}

export function liveAdmissionSnapshot() {
  return { estimatedTokens, inFlight, windowRemainingMs: Math.max(0, WINDOW_MS - (Date.now() - windowStartedAt)) };
}
