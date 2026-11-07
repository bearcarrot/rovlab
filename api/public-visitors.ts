// Today's unique visitors for the Home page: GET /api/public-visitors -> { "visitors": <number> }.
// Uses Cloudflare's adaptive HTTP analytics grouped by client IP over the current Bangkok calendar day.
// Unlike httpRequests1dGroups (which resets at UTC midnight / 07:00 Bangkok), this accepts an exact time window.
// Adaptive analytics is sampled, so this remains an approximate unique-IP count (bots included).
//
// Vercel's CDN holds a good answer for 1h (s-maxage), limiting Cloudflare calls. No cron, storage or Supabase.
// The query is capped at 10,000 IP groups; a full page is treated as incomplete rather than undercounted.
// Failures are never cached; per edge instance we back off and answer from the last good value if it is from today (Bangkok).
//
// Env (server only): CF_ANALYTICS_TOKEN (read-only "Analytics:Read" token), CF_ZONE_ID.

export const config = { runtime: "edge" };

const TTL = 3600; // 1h on the CDN
const SWR = 300;
const FAIL_COOLDOWN_MS = 5 * 60 * 1000;
const MAX_IP_GROUPS = 10_000;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

type Env = Record<string, string | undefined>;
const readEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};

let lastGood: { n: number; day: string } | null = null;
let failedUntil = 0;

export function __resetPublicVisitorsForTests(): void {
  lastGood = null;
  failedUntil = 0;
}

// Exact Bangkok calendar-day window, expressed as UTC instants for Cloudflare's Time filters.
export function bangkokDayWindow(now: number): { day: string; start: string; end: string } {
  const shifted = new Date(now + BANGKOK_OFFSET_MS);
  const day = shifted.toISOString().slice(0, 10);
  const start = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - BANGKOK_OFFSET_MS);
  return { day, start: start.toISOString(), end: new Date(now).toISOString() };
}

// Each result row represents one distinct client IP across the requested time window.
export function parseVisitors(v: unknown): number | null {
  const j = v as { errors?: unknown; data?: { viewer?: { zones?: { httpRequestsAdaptiveGroups?: { dimensions?: { clientIP?: unknown } }[] }[] } } } | null;
  if (j?.errors) return null;
  const groups = j?.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
  if (!Array.isArray(groups)) return null;
  // Do not return a silently truncated count if the API reaches its page limit.
  if (groups.length >= MAX_IP_GROUPS) return null;
  if (!groups.every((group) => typeof group?.dimensions?.clientIP === "string" && group.dimensions.clientIP.length > 0)) return null;
  return groups.length;
}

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

const QUERY = `query($zone:String!,$start:Time!,$end:Time!){viewer{zones(filter:{zoneTag:$zone}){httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$start,datetime_lt:$end,clientRequestHTTPHost:"rovlab.app",requestSource:"eyeball"}){dimensions{clientIP}}}}}`;

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") return reply(405, "Method not allowed", "no-store", { allow: "GET" });
  if (new URL(request.url).search) return reply(400, "No parameters accepted", "no-store");

  const now = Date.now();
  const { day, start, end } = bangkokDayWindow(now);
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
      body: JSON.stringify({ query: QUERY, variables: { zone, start, end } }),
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
