// Public Home-page statistics. The count is served by /api/public-stats (CDN-cached for 24h, see api/public-stats.ts);
// the browser never queries Supabase for it. One request per page load, shared by every caller, and a failure is remembered
// for the session so nothing retries on route changes.

const ENDPOINT = "/api/public-stats";
const VISITORS_ENDPOINT = "/api/public-visitors";

// The server rounds down to hundreds. Below this we show nothing rather than a small number that looks unimpressive or exact.
export const MIN_VISIBLE_ACCOUNTS = 100;

export function parseAccountsResponse(v: unknown): number | null {
  const n = (v as { accounts?: unknown } | null)?.accounts;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= MIN_VISIBLE_ACCOUNTS ? n : null;
}

let pending: Promise<number | null> | null = null;

export function getAccountCount(): Promise<number | null> {
  if (!pending) {
    pending = fetch(ENDPOINT, { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then(parseAccountsResponse)
      .catch(() => null);
  }
  return pending;
}

export function __resetAccountCountForTests(): void {
  pending = null;
  pendingVisitors = null;
}

// Today's unique visitors (Cloudflare daily uniques by client IP, so approximate; CDN-cached 1h, see api/public-visitors.ts).
// The Cloudflare day is cut at UTC midnight, i.e. it restarts at 07:00 Bangkok time. 0 is hidden: an empty morning reads as broken.
export function parseVisitorsResponse(v: unknown): number | null {
  const n = (v as { visitors?: unknown } | null)?.visitors;
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null;
}

let pendingVisitors: Promise<number | null> | null = null;

export function getVisitorCount(): Promise<number | null> {
  if (!pendingVisitors) {
    pendingVisitors = fetch(VISITORS_ENDPOINT, { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then(parseVisitorsResponse)
      .catch(() => null);
  }
  return pendingVisitors;
}
