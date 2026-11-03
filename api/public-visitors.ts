// Today's page views for the Home page: GET /api/public-visitors -> { "visitors": <number> }.
//
// Source: Cloudflare GraphQL Analytics, zone httpRequests1hGroups, sum(pageViews) from Asia/Bangkok midnight until now. Hourly
// groups are summed because the daily group is cut at UTC midnight; `uniques` is NOT summed (hourly uniques double-count), so
// the metric is page views, not unique visitors, and the UI says so.
//
// Same pattern as api/public-stats.ts: Vercel's CDN holds a good answer for 1h (s-maxage), so Cloudflare is asked about once an
// hour per CDN region instead of once per visitor, with no cron, no storage and no Supabase. Failures are never cached; per edge
// instance we back off for FAIL_COOLDOWN_MS and answer from the last good value if it is from today (Bangkok), otherwise 503 and
// the client hides the visitor section.
//
// Failures log one short server-side line (never the token, never in the response); the backoff keeps that to ~1 line / 5 min / instance.
//
// Env (server only): CF_ANALYTICS_TOKEN (read-only "Analytics:Read" token), CF_ZONE_ID.

export const config = { runtime: "edge" };

const TTL = 3600; // 1h on the CDN
const SWR = 300; // short on purpose: a stale value must not outlive the Bangkok day by much
const FAIL_COOLDOWN_MS = 5 * 60 * 1000;
const BKK_MS = 7 * 3600 * 1000; // Asia/Bangkok has no DST
const DAY_MS = 86400000;

type Env = Record<string, string | undefined>;
const readEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};

let lastGood: { n: number; day: string } | null = null;
let failedUntil = 0;

export function __resetPublicVisitorsForTests(): void {
  lastGood = null;
  failedUntil = 0;
}

// Start of today in Bangkok (as a UTC ISO string) and today's Bangkok date.
export function bangkokToday(now: number): { from: string; day: string } {
  const from = new Date(Math.floor((now + BKK_MS) / DAY_MS) * DAY_MS - BKK_MS).toISOString();
  return { from, day: new Date(now + BKK_MS).toISOString().slice(0, 10) };
}

export function parseVisitors(v: unknown): number | null {
  const j = v as { errors?: unknown; data?: { viewer?: { zones?: { httpRequests1hGroups?: { sum?: { pageViews?: unknown } }[] }[] } } } | null;
  if (j?.errors) return null;
  const groups = j?.data?.viewer?.zones?.[0]?.httpRequests1hGroups;
  if (!Array.isArray(groups)) return null;
  let total = 0;
  for (const g of groups) {
    const n = g?.sum?.pageViews;
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return null;
    total += n;
  }
  return total;
}

// Short reason for the server log: Cloudflare's own error messages if present, otherwise what was missing.
function describe(v: unknown): string {
  const errs = (v as { errors?: { message?: unknown }[] } | null)?.errors;
  if (Array.isArray(errs) && errs.length) return errs.map((e) => String(e?.message ?? "error")).join("; ").slice(0, 200);
  return "no zone data (wrong zone id, or token cannot see the zone)";
}

const reply = (status: number, body: unknown, cacheControl: string, extra: Record<string, string> = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: {
      "content-type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
      "cache-control": cacheControl,
      ...extra,
    },
  });

function failure(day: string): Response {
  if (lastGood !== null && lastGood.day === day) {
    return reply(200, { visitors: lastGood.n }, "public, max-age=0, s-maxage=300, stale-while-revalidate=300");
  }
  return reply(503, { visitors: null }, "no-store");
}

const QUERY = `query($zone:String!,$from:Time!,$to:Time!){viewer{zones(filter:{zoneTag:$zone}){httpRequests1hGroups(limit:25,filter:{datetime_geq:$from,datetime_lt:$to}){sum{pageViews}}}}}`;

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") return reply(405, "Method not allowed", "no-store", { allow: "GET" });
  // No parameters: every distinct query string would otherwise be its own CDN cache entry and its own Cloudflare call.
  if (new URL(request.url).search) return reply(400, "No parameters accepted", "no-store");

  const now = Date.now();
  const { from, day } = bangkokToday(now);
  if (now < failedUntil) return failure(day);

  const env = readEnv();
  const token = env.CF_ANALYTICS_TOKEN;
  const zone = env.CF_ZONE_ID;
  if (!token || !zone) {
    console.error(`public-visitors: missing env (CF_ANALYTICS_TOKEN set: ${!!token}, CF_ZONE_ID set: ${!!zone})`);
    return reply(503, { visitors: null }, "no-store");
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const upstream = await fetch("https://api.cloudflare.com/client/v4/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { zone, from, to: new Date(now).toISOString() } }),
      signal: ctrl.signal,
    });
    if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
    const body: unknown = await upstream.json();
    const visitors = parseVisitors(body);
    if (visitors === null) throw new Error(`unexpected payload: ${describe(body)}`);
    lastGood = { n: visitors, day };
    failedUntil = 0;
    return reply(200, { visitors }, `public, max-age=0, s-maxage=${TTL}, stale-while-revalidate=${SWR}`);
  } catch (e) {
    failedUntil = now + FAIL_COOLDOWN_MS;
    console.error(`public-visitors: ${e instanceof Error ? e.message : "failed"}`);
    return failure(day);
  } finally {
    clearTimeout(timer);
  }
}
