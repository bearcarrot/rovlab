export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

const PROXY_TTL: Record<string, [number, number]> = {
  heroes: [1800, 86400],
  hero_stats: [1800, 86400],
  patches: [1800, 86400],
  tier_lists: [1800, 86400],
  tier_list_entries: [1800, 86400],
  hero_balance_changes: [1800, 86400],
  hero_counters: [21600, 86400],
  hero_synergies: [21600, 86400],
  hero_abilities: [21600, 86400],
};

const MAX_QUERY = 2000;
const BAD_QUERY = /[\u0000-\u001f\u007f#]/;
const ANNOUNCEMENT_COLUMNS =
  "id,title,content,media_type,media_url,link_url,link_label,status,priority,is_dismissible,starts_at,ends_at,created_at,updated_at";
const ANNOUNCEMENT_TTL_SECONDS = 60;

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
  if (hit) return hit;
  const response = await load();
  if (response.ok && ttl > 0) {
    const headers = new Headers(response.headers);
    // Preserve a response-specific TTL (announcement snapshots expire at the next schedule
    // boundary); only apply the table default when the loader did not provide one.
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
  } catch {
    return plain(502, "Announcement source unavailable");
  } finally {
    clearTimeout(timeout);
  }
  if (!itemsResponse.ok || !scheduleResponse.ok) return plain(502, "Announcement source unavailable");
  const [items, scheduleData] = await Promise.all([itemsResponse.json(), scheduleResponse.json()]);
  const schedule = Array.isArray(scheduleData) ? scheduleData[0] : scheduleData;
  if (!Array.isArray(items) || !schedule || typeof schedule.server_now !== "string") {
    return plain(502, "Invalid announcement response");
  }
  const serverNow = Date.parse(schedule.server_now);
  const nextChange = schedule.next_change == null ? null : Date.parse(schedule.next_change);
  if (!Number.isFinite(serverNow) || (nextChange !== null && !Number.isFinite(nextChange))) {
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
  if (request.method !== "GET") {
    return plain(405, "Method not allowed", { allow: "GET" });
  }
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
      return new Response(body, {
        status: upstream.status,
        headers: {
          "content-type": upstream.headers.get("content-type") ?? "application/json",
          "cache-control": upstream.ok ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${swr}` : "no-store",
        },
      });
    } catch {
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
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
    });
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.delete("set-cookie");
    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch {
    return plain(502, "Supabase REST unavailable");
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return plain(503, "Proxy is not configured");
    const path = new URL(request.url).pathname;
    if (path === "/api/sb") return handleApiSb(request, env);
    if (path.startsWith("/sb-rest/")) return handleSbRest(request, env);
    return plain(404, "Not found");
  },
};
