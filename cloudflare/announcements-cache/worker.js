const ANNOUNCEMENT_COLUMNS =
  "id,title,content,media_type,media_url,link_url,link_label,status,priority,is_dismissible,starts_at,ends_at,created_at,updated_at";
const CACHE_TTL_SECONDS = 60;
const CACHE_PATH = "/__rovlab_cache/announcements/v1";

function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

function supabaseHeaders(key) {
  const headers = { apikey: key, accept: "application/json" };
  // Legacy anon JWTs need Authorization. New sb_publishable keys are sent only as apikey.
  if (!key.startsWith("sb_")) headers.authorization = `Bearer ${key}`;
  return headers;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/announcements-cache") return json(404, { error: "Not found" });
    if (request.method !== "GET") return json(405, { error: "Method not allowed" }, { allow: "GET" });

    const cacheKey = new Request(`${url.origin}${CACHE_PATH}`, { method: "GET" });
    const cache = caches.default;
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set("x-rovlab-cache", "HIT");
      return new Response(cached.body, { status: cached.status, headers });
    }

    const base = env.SUPABASE_URL?.replace(/\\/+$/, "");
    const key = env.SUPABASE_ANON_KEY;
    if (!base || !key) return json(503, { error: "Cache upstream is not configured" });

    const headers = supabaseHeaders(key);
    const startedAt = Date.now();
    const timeout = AbortSignal.timeout(8000);
    try {
      const [itemsResponse, scheduleResponse] = await Promise.all([
        fetch(`${base}/rest/v1/announcements?select=${encodeURIComponent(ANNOUNCEMENT_COLUMNS)}&order=created_at.desc&limit=50`, {
          headers,
          signal: timeout,
        }),
        fetch(`${base}/rest/v1/rpc/get_announcement_schedule`, {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: "{}",
          signal: timeout,
        }),
      ]);

      if (!itemsResponse.ok || !scheduleResponse.ok) {
        return json(502, { error: "Announcement source unavailable" });
      }

      const [items, scheduleData] = await Promise.all([itemsResponse.json(), scheduleResponse.json()]);
      const schedule = Array.isArray(scheduleData) ? scheduleData[0] : scheduleData;
      if (!Array.isArray(items) || !schedule || typeof schedule.server_now !== "string") {
        return json(502, { error: "Invalid announcement response" });
      }

      const serverNow = Date.parse(schedule.server_now);
      const nextChange = schedule.next_change == null ? null : Date.parse(schedule.next_change);
      if (!Number.isFinite(serverNow) || (nextChange !== null && !Number.isFinite(nextChange))) {
        return json(502, { error: "Invalid announcement schedule" });
      }

      // Expire before the next publication/expiry boundary. Subtract request time and a 1s safety margin.
      const boundaryTtl = nextChange === null
        ? CACHE_TTL_SECONDS
        : Math.floor((nextChange - serverNow - (Date.now() - startedAt)) / 1000) - 1;
      const ttl = Math.max(0, Math.min(CACHE_TTL_SECONDS, boundaryTtl));
      const response = json(200, {
        items,
        schedule: { serverNow: schedule.server_now, nextChange: schedule.next_change ?? null },
      }, {
        "cache-control": `public, max-age=0, s-maxage=${ttl}`,
        "x-rovlab-cache": "MISS",
      });

      // A zero TTL means a boundary is imminent; return fresh data but do not cache it.
      if (ttl > 0) await cache.put(cacheKey, response.clone());
      return response;
    } catch {
      return json(502, { error: "Announcement source unavailable" });
    }
  },
};
