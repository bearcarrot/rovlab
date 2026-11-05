// Today's unique visitors for the Home page: GET /api/public-visitors -> { "visitors": <number> }.
//
// Source: Cloudflare GraphQL Analytics, zone httpRequests1dGroups, uniq { uniques } for the current UTC date. The daily group is
// cut at UTC midnight (07:00 in Bangkok), so the number restarts at 07:00 Thai time. Hourly uniques cannot be summed into a
// Bangkok-midnight window (they double-count), so there is no way to align it to Bangkok midnight with this API.
// Cloudflare counts unique client IPs: approximate (several people behind one mobile IP count once, one person on two networks
// counts twice, bots are included). The UI therefore says "โดยประมาณ".
//
// Same pattern as api/public-stats.ts: Vercel's CDN holds a good answer for 1h (s-maxage), so Cloudflare is asked about once an
// hour per CDN region instead of once per visitor, with no cron, no storage and no Supabase. Failures are never cached; per edge
// instance we back off for FAIL_COOLDOWN_MS and answer from the last good value if it is from today (UTC), otherwise 503 and
// the client hides the visitor section.
//
// Failures log one short server-side line (never the token, never in the response); the backoff keeps that to ~1 line / 5 min / instance.
//
// Env (server only): CF_ANALYTICS_TOKEN (read-only "Analytics:Read" token), CF_ZONE_ID.

export const config = { runtime: "edge" };

const TTL = 3600; // 1h on the CDN
const SWR = 300; // short on purpose: a stale value must not outlive the UTC day by much
const FAIL_COOLDOWN_MS = 5 * 60 * 1000;

type Env = Record<string, string | undefined>;
const readEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};

let lastGood: { n: number; day: string } | null = null;
let failedUntil = 0;

export function __resetPublicVisitorsForTests(): void {
  lastGood = null;
  failedUntil = 0;
}

// Today's UTC date (YYYY-MM-DD): the day Cloudflare's daily group is keyed by.
export function utcToday(now: number): { day: string } {
  return { day: new Date(now).toISOString().slice(0, 10) };
}

// One daily group = unique visitors so far today. No group yet (very start of the UTC day) = 0, which the client hides.
export function parseVisitors(v: unknown): number | null {
  const j = v as { errors?: unknown; data?: { viewer?: { zones?: { httpRequests1dGroups?: { uniq?: { uniques?: unknown } }[] }[] } } } | null;
  if (j?.errors) return null;
  const groups = j?.data?.viewer?.zones?.[0]?.httpRequests1dGroups;
  if (!Array.isArray(groups)) return null;
  if (groups.length === 0) return 0;
  const n = groups[0]?.uniq?.uniques;
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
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

const QUERY = `query($zone:String!,$day:Date!){viewer{zones(filter:{zoneTag:$zone}){httpRequests1dGroups(limit:1,filter:{date_geq:$day,date_leq:$day}){uniq{uniques}}}}}`;

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") return reply(405, "Method not allowed", "no-store", { allow: "GET" });
  // No parameters: every distinct query string would otherwise be its own CDN cache entry and its own Cloudflare call.
  if (new URL(request.url).search) return reply(400, "No parameters accepted", "no-store");

  const now = Date.now();
  const { day } = utcToday(now);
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
      body: JSON.stringify({ query: QUERY, variables: { zone, day } }),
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
