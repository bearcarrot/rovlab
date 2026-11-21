export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  CF_ANALYTICS_TOKEN?: string;
  CF_ZONE_ID?: string;
}

const PROXY_TTL: Record<string, [number, number]> = {
  // Stable game data: refresh every 6 hours.
  heroes: [21600, 86400],
  patches: [21600, 86400],
  hero_balance_changes: [21600, 86400],
  hero_counters: [21600, 86400],
  hero_synergies: [21600, 86400],
  hero_abilities: [21600, 86400],
  hero_roles: [21600, 86400],
  hero_lanes: [21600, 86400],
  // Admin-imported stats: refresh every 6 hours.
  hero_stats: [21600, 86400],
  // Community tier lists can change more often.
  tier_lists: [300, 1800],
  tier_list_entries: [300, 1800],
};

const MAX_QUERY = 2000;
const BAD_QUERY = /[\u0000-\u001f\u007f#]/;
const ANNOUNCEMENT_COLUMNS =
  "id,title,content,media_type,media_url,link_url,link_label,status,priority,is_dismissible,starts_at,ends_at,created_at,updated_at";
const ANNOUNCEMENT_TTL_SECONDS = 60;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const MAX_IP_GROUPS = 10_000;
const MAX_SPONSORS = 6;
const PUBLIC_STATS_TTL = 86400;
const PUBLIC_STATS_SWR = 604800;
const PUBLIC_SPONSORS_TTL = 3600;
const PUBLIC_SPONSORS_SWR = 86400;
const PUBLIC_VISITORS_TTL = 3600;
const PUBLIC_VISITORS_SWR = 300;
const FAIL_COOLDOWN_MS = 5 * 60 * 1000;
const ERROR_LOG_COOLDOWN_MS = 60 * 1000;
const MAX_ERROR_LOG_KEYS = 32;
const errorLogLastAt = new Map<string, number>();

function safeResourceLabel(value: string): string {
  return /^[A-Za-z0-9_]{1,64}$/.test(value) ? value : "other";
}

function logProxyError(key: string, detail: Record<string, string | number>): void {
  const now = Date.now();
  if (now - (errorLogLastAt.get(key) ?? 0) < ERROR_LOG_COOLDOWN_MS) return;
  if (!errorLogLastAt.has(key) && errorLogLastAt.size >= MAX_ERROR_LOG_KEYS) {
    const oldest = errorLogLastAt.keys().next().value;
    if (oldest !== undefined) errorLogLastAt.delete(oldest);
  }
  errorLogLastAt.set(key, now);
  // Never include request URLs, query strings, headers, payloads, IPs or user identifiers.
  console.error(JSON.stringify({ event: "proxy_error", ...detail }));
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

export interface PublicSponsor {
  id: string;
  name: string;
  tagline: string;
  logo_url: string | null;
  link_url: string;
}

const HTTPS = /^https:\/\/[^\s"'<>\\]{1,2040}$/;
const LOGO = /^https:\/\/assets\.rovlab\.app\/[^\s"'<>\\?#]{1,500}\.(?:jpe?g|png|webp)$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let visitorLastGood: { count: number; day: string } | null = null;
let visitorFailedUntil = 0;
let statsLastGood: number | null = null;
let statsFailedUntil = 0;
let sponsorsLastGood: PublicSponsor[] | null = null;
let sponsorsFailedUntil = 0;

export function bangkokDayWindow(now: number): { day: string; start: string; end: string } {
  const shifted = new Date(now + BANGKOK_OFFSET_MS);
  const day = shifted.toISOString().slice(0, 10);
  const start = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - BANGKOK_OFFSET_MS);
  return { day, start: start.toISOString(), end: new Date(now).toISOString() };
}

export function parsePublicVisitors(value: unknown): number | null {
  const payload = value as {
    errors?: unknown;
    data?: { viewer?: { zones?: { httpRequestsAdaptiveGroups?: { dimensions?: { clientIP?: unknown } }[] }[] } };
  } | null;
  if (payload?.errors) return null;
  const groups = payload?.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups;
  if (!Array.isArray(groups) || groups.length >= MAX_IP_GROUPS) return null;
  if (!groups.every((group) => typeof group?.dimensions?.clientIP === "string" && group.dimensions.clientIP.length > 0)) return null;
  return groups.length;
}

export function parsePublicAccounts(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function parsePublicSponsors(value: unknown): PublicSponsor[] | null {
  if (!Array.isArray(value)) return null;
  const out: PublicSponsor[] = [];
  for (const row of value) {
    if (typeof row !== "object" || row === null) continue;
    const item = row as Record<string, unknown>;
    if (typeof item.id !== "string" || !UUID.test(item.id)) continue;
    if (typeof item.name !== "string" || item.name.trim() === "" || item.name.length > 160) continue;
    if (typeof item.link_url !== "string" || !HTTPS.test(item.link_url)) continue;
    out.push({
      id: item.id,
      name: item.name,
      tagline: typeof item.tagline === "string" && item.tagline.length <= 280 ? item.tagline : "",
      logo_url: typeof item.logo_url === "string" && LOGO.test(item.logo_url) ? item.logo_url : null,
      link_url: item.link_url,
    });
    if (out.length >= MAX_SPONSORS) break;
  }
  return out;
}

function json(status: number, body: unknown, cacheControl = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cacheControl },
  });
}

function plain(status: number, body: string, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8", ...extra },
  });
}

function supabaseHeaders(key: string): Headers {
  const headers = new Headers({ apikey: key, Accept: "application/json" });
  if (!key.startsWith("sb_")) headers.set("Authorization", `Bearer ${key}`);
  return headers;
}

async function cachedPublicRead(request: Request, ttl: number, swr: number, load: () => Promise<Response>): Promise<Response> {
  const cache = caches.default;
  const key = new Request(request.url, { method: "GET" });
  const hit = await cache.match(key);
  // Successful cache hits/misses are intentionally silent. Rare upstream failures
  // are logged at their source below, with a per-resource cooldown.
  if (hit) return hit;
  const response = await load();
  if (response.ok && ttl > 0) {
    const headers = new Headers(response.headers);
    if (!headers.has("cache-control")) {
      headers.set("cache-control", `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${swr}`);
    }
    const stored = new Response(response.clone().body, { status: response.status, statusText: response.statusText, headers });
    await cache.put(key, stored).catch(() => undefined);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  return response;
}

async function announcementSnapshot(env: Env): Promise<Response> {
  const base = env.SUPABASE_URL.replace(/\/+$/, "");
  const headers = supabaseHeaders(env.SUPABASE_ANON_KEY);
  const scheduleHeaders = supabaseHeaders(env.SUPABASE_ANON_KEY);
  scheduleHeaders.set("content-type", "application/json");
  const startedAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let itemsResponse: Response;
  let scheduleResponse: Response;
  try {
    [itemsResponse, scheduleResponse] = await Promise.all([
      fetch(`${base}/rest/v1/announcements?select=${encodeURIComponent(ANNOUNCEMENT_COLUMNS)}&order=created_at.desc&limit=50`, { headers, signal: controller.signal }),
      fetch(`${base}/rest/v1/rpc/get_announcement_schedule`, {
        method: "POST", headers: scheduleHeaders, body: "{}", signal: controller.signal,
      }),
    ]);
  } catch (error) {
    logProxyError("announcement:fetch", { event: "announcement_source_error", reason: errorName(error) });
    return plain(502, "Announcement source unavailable");
  } finally {
    clearTimeout(timeout);
  }
  if (!itemsResponse.ok || !scheduleResponse.ok) {
    logProxyError("announcement:status", {
      event: "announcement_source_error",
      itemsStatus: itemsResponse.status,
      scheduleStatus: scheduleResponse.status,
    });
    return plain(502, "Announcement source unavailable");
  }
  const [items, scheduleData] = await Promise.all([itemsResponse.json(), scheduleResponse.json()]);
  const schedule = Array.isArray(scheduleData) ? scheduleData[0] : scheduleData;
  if (!Array.isArray(items) || !schedule || typeof schedule.server_now !== "string") {
    logProxyError("announcement:invalid", { event: "announcement_invalid_response", reason: "shape" });
    return plain(502, "Invalid announcement response");
  }
  const serverNow = Date.parse(schedule.server_now);
  const nextChange = schedule.next_change == null ? null : Date.parse(schedule.next_change);
  if (!Number.isFinite(serverNow) || (nextChange !== null && !Number.isFinite(nextChange))) {
    logProxyError("announcement:schedule", { event: "announcement_invalid_response", reason: "schedule" });
    return plain(502, "Invalid announcement schedule");
  }
  const boundaryTtl = nextChange === null
    ? ANNOUNCEMENT_TTL_SECONDS
    : Math.floor((nextChange - serverNow - (Date.now() - startedAt)) / 1000) - 1;
  const ttl = Math.max(0, Math.min(ANNOUNCEMENT_TTL_SECONDS, boundaryTtl));
  return json(200, {
    items,
    schedule: { serverNow: schedule.server_now, nextChange: schedule.next_change ?? null },
  }, ttl > 0 ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=0` : "no-store");
}

async function handleApiSb(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return plain(405, "Method not allowed", { allow: "GET" });
  const url = new URL(request.url);
  const table = url.searchParams.get("t") ?? "";
  const query = url.searchParams.get("q") ?? "";
  if (table === "announcement_snapshot") {
    if (query) return plain(400, "Unexpected query");
    return cachedPublicRead(request, ANNOUNCEMENT_TTL_SECONDS, 0, () => announcementSnapshot(env));
  }
  if (!Object.prototype.hasOwnProperty.call(PROXY_TTL, table)) return plain(403, "Table not allowed");
  if (!query || query.length > MAX_QUERY || BAD_QUERY.test(query)) return plain(400, "Bad query");
  const [ttl, swr] = PROXY_TTL[table];
  return cachedPublicRead(request, ttl, swr, async () => {
    try {
      const upstream = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/${table}?${query}`, {
        headers: supabaseHeaders(env.SUPABASE_ANON_KEY),
      });
      const body = await upstream.text();
      if (!upstream.ok) {
        logProxyError(`supabase:${table}:${upstream.status}`, {
          event: "supabase_proxy_response_error", resource: table, status: upstream.status,
        });
      }
      return new Response(body, {
        status: upstream.status,
        headers: {
          "content-type": upstream.headers.get("content-type") ?? "application/json",
          "cache-control": upstream.ok ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${swr}` : "no-store",
        },
      });
    } catch (error) {
      logProxyError(`supabase:${table}`, { event: "supabase_proxy_error", resource: table, reason: errorName(error) });
      return plain(502, "Upstream unavailable");
    }
  });
}

async function handleSbRest(request: Request, env: Env): Promise<Response> {
  const incoming = new URL(request.url);
  const suffix = incoming.pathname.slice("/sb-rest/".length);
  if (!suffix || suffix.split("/").some((part) => part === "." || part === "..")) return plain(400, "Bad path");
  const target = new URL(`/rest/v1/${suffix}${incoming.search}`, env.SUPABASE_URL);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("connection");
  headers.delete("content-length");
  const table = suffix.split("/")[0];
  const isPublicAnonRead = request.method === "GET" &&
    Object.prototype.hasOwnProperty.call(PROXY_TTL, table) &&
    headers.get("apikey") === env.SUPABASE_ANON_KEY &&
    (!headers.has("authorization") || headers.get("authorization") === `Bearer ${env.SUPABASE_ANON_KEY}`);
  const [cacheTtl, cacheSwr] = PROXY_TTL[table] ?? [300, 1800];
  const load = async () => {
    try {
      const upstream = await fetch(target, {
        method: request.method,
        headers,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
        redirect: "manual",
      });
      if (!upstream.ok && (upstream.status >= 500 || upstream.status === 429)) {
        logProxyError(`supabase-rest:${table}:${upstream.status}`, {
          event: "supabase_rest_proxy_response_error", resource: table, method: request.method, status: upstream.status,
        });
      }
      const responseHeaders = new Headers(upstream.headers);
      responseHeaders.delete("set-cookie");
      if (isPublicAnonRead && upstream.ok) responseHeaders.set("cache-control", `public, max-age=0, s-maxage=${cacheTtl}, stale-while-revalidate=${cacheSwr}`);
      return new Response(request.method === "HEAD" ? null : upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      logProxyError(`supabase-rest:${safeResourceLabel(table)}`, {
        event: "supabase_rest_proxy_error", resource: safeResourceLabel(table), method: request.method, reason: errorName(error),
      });
      return plain(502, "Supabase REST unavailable");
    }
  };
  if (isPublicAnonRead) return cachedPublicRead(request, cacheTtl, cacheSwr, load);
  return load();
}

function validPublicRequest(request: Request): Response | null {
  if (request.method !== "GET") return plain(405, "Method not allowed", { allow: "GET" });
  const params = new URL(request.url).searchParams;
  if (params.size > 10) return plain(400, "Invalid tracking parameters");
  for (const [key, value] of params) {
    if (!/^utm_[a-z0-9_]{1,40}$/i.test(key) || value.length > 256 || /[\u0000-\u001f\u007f]/.test(value)) {
      return plain(400, "Invalid tracking parameters");
    }
  }
  return null;
}

function publicCacheRequest(request: Request): Request {
  const url = new URL(request.url);
  return new Request(url.origin + url.pathname, request);
}

function publicFailure<T>(value: T | null, key: string, swr: number): Response {
  return value !== null
    ? json(200, { [key]: value }, `public, max-age=0, s-maxage=300, stale-while-revalidate=${swr}`)
    : json(503, { [key]: null });
}

const VISITORS_QUERY = `query($zone:String!,$start:Time!,$end:Time!){viewer{zones(filter:{zoneTag:$zone}){httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$start,datetime_lt:$end,clientRequestHTTPHost:"rovlab.app",requestSource:"eyeball"}){dimensions{clientIP}}}}}`;

async function handlePublicVisitors(request: Request, env: Env): Promise<Response> {
  const invalid = validPublicRequest(request);
  if (invalid) return invalid;
  return cachedPublicRead(publicCacheRequest(request), PUBLIC_VISITORS_TTL, PUBLIC_VISITORS_SWR, async () => {
    const now = Date.now();
    const { day, start, end } = bangkokDayWindow(now);
    if (now < visitorFailedUntil) {
      return visitorLastGood?.day === day
        ? json(200, { visitors: visitorLastGood.count }, "public, max-age=0, s-maxage=300, stale-while-revalidate=300")
        : json(503, { visitors: null });
    }
    if (!env.CF_ANALYTICS_TOKEN || !env.CF_ZONE_ID) return json(503, { visitors: null });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch("https://api.cloudflare.com/client/v4/graphql", {
        method: "POST",
        headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: VISITORS_QUERY, variables: { zone: env.CF_ZONE_ID, start, end } }),
        signal: controller.signal,
      });
      if (!upstream.ok) throw new Error(`Cloudflare Analytics ${upstream.status}`);
      const count = parsePublicVisitors(await upstream.json());
      if (count === null) throw new Error("Invalid Cloudflare Analytics response");
      visitorLastGood = { count, day };
      visitorFailedUntil = 0;
      return json(200, { visitors: count }, `public, max-age=0, s-maxage=${PUBLIC_VISITORS_TTL}, stale-while-revalidate=${PUBLIC_VISITORS_SWR}`);
    } catch (error) {
      logProxyError("public-visitors", { event: "public_visitors_error", reason: errorName(error) });
      visitorFailedUntil = now + FAIL_COOLDOWN_MS;
      return visitorLastGood?.day === day
        ? json(200, { visitors: visitorLastGood.count }, "public, max-age=0, s-maxage=300, stale-while-revalidate=300")
        : json(503, { visitors: null });
    } finally {
      clearTimeout(timeout);
    }
  });
}

async function handlePublicStats(request: Request, env: Env): Promise<Response> {
  const invalid = validPublicRequest(request);
  if (invalid) return invalid;
  return cachedPublicRead(publicCacheRequest(request), PUBLIC_STATS_TTL, PUBLIC_STATS_SWR, async () => {
    if (Date.now() < statsFailedUntil) return publicFailure(statsLastGood, "accounts", 3600);
    const headers = supabaseHeaders(env.SUPABASE_ANON_KEY);
    headers.set("content-type", "application/json");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/get_public_account_count`, {
        method: "POST", headers, body: "{}", signal: controller.signal,
      });
      if (!upstream.ok) throw new Error(`Supabase RPC ${upstream.status}`);
      const count = parsePublicAccounts(await upstream.json());
      if (count === null) throw new Error("Invalid public account count");
      statsLastGood = count;
      statsFailedUntil = 0;
      return json(200, { accounts: count }, `public, max-age=0, s-maxage=${PUBLIC_STATS_TTL}, stale-while-revalidate=${PUBLIC_STATS_SWR}`);
    } catch (error) {
      logProxyError("public-stats", { event: "public_stats_error", reason: errorName(error) });
      statsFailedUntil = Date.now() + FAIL_COOLDOWN_MS;
      return publicFailure(statsLastGood, "accounts", 3600);
    } finally {
      clearTimeout(timeout);
    }
  });
}

async function handlePublicSponsors(request: Request, env: Env): Promise<Response> {
  const invalid = validPublicRequest(request);
  if (invalid) return invalid;
  return cachedPublicRead(publicCacheRequest(request), PUBLIC_SPONSORS_TTL, PUBLIC_SPONSORS_SWR, async () => {
    if (Date.now() < sponsorsFailedUntil) return publicFailure(sponsorsLastGood, "sponsors", 3600);
    const headers = supabaseHeaders(env.SUPABASE_ANON_KEY);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(
        `${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/sponsors?select=id,name,tagline,logo_url,link_url&order=created_at.asc&limit=${MAX_SPONSORS}`,
        { headers, signal: controller.signal },
      );
      if (!upstream.ok) throw new Error(`Supabase sponsors ${upstream.status}`);
      const sponsors = parsePublicSponsors(await upstream.json());
      if (sponsors === null) throw new Error("Invalid public sponsors response");
      sponsorsLastGood = sponsors;
      sponsorsFailedUntil = 0;
      return json(200, { sponsors }, `public, max-age=0, s-maxage=${PUBLIC_SPONSORS_TTL}, stale-while-revalidate=${PUBLIC_SPONSORS_SWR}`);
    } catch (error) {
      logProxyError("public-sponsors", { event: "public_sponsors_error", reason: errorName(error) });
      sponsorsFailedUntil = Date.now() + FAIL_COOLDOWN_MS;
      return publicFailure(sponsorsLastGood, "sponsors", 3600);
    } finally {
      clearTimeout(timeout);
    }
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return plain(503, "Proxy is not configured");
    const path = new URL(request.url).pathname;
    if (path === "/api/sb") return handleApiSb(request, env);
    if (path === "/api/public-visitors") return handlePublicVisitors(request, env);
    if (path === "/api/public-stats") return handlePublicStats(request, env);
    if (path === "/api/public-sponsors") return handlePublicSponsors(request, env);
    if (path.startsWith("/sb-rest/")) return handleSbRest(request, env);
    return plain(404, "Not found");
  },
};
