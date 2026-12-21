import { boundedPublicQuery, isPostgrestReadQuery } from "./query.ts";

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  CF_ANALYTICS_TOKEN?: string;
  CF_ZONE_ID?: string;
  // "on" only together with `[cache] enabled = true` in wrangler.toml (both are set there). Anything else keeps the
  // previous behaviour exactly: per-data-center caches.default, short TTLs, no purge endpoint.
  WORKERS_CACHE?: string;
}

// The subset of the execution context this Worker uses. `cache` is Workers Cache (ctx.cache.purge purges every data center).
type PurgeResult = { success: boolean; errors?: { code?: number; message?: string }[] };
export interface Ctx {
  cache?: { purge(options: { tags: string[] }): Promise<PurgeResult> };
}

// Legacy (WORKERS_CACHE off) per-data-center TTLs, unchanged. With Workers Cache on, every table below uses EDGE_TTL instead,
// because an admin save purges the affected tags right away (see handlePurge).
export const PROXY_TTL: Record<string, [number, number]> = {
  // Stable game data: refresh every 6 hours.
  heroes: [21600, 86400],
  patches: [21600, 86400],
  hero_balance_changes: [21600, 86400],
  hero_counters: [21600, 86400],
  hero_synergies: [21600, 86400],
  hero_abilities: [21600, 86400],
  hero_roles: [21600, 86400],
  hero_lanes: [21600, 86400],
  effect_tag_styles: [21600, 86400],
  // Game catalog (items, runes, spells, enchantments): public read using (true), admin-edited.
  items: [21600, 86400],
  rune: [21600, 86400],
  challenger_spells: [21600, 86400],
  enchantments: [21600, 86400],
  enchantment_trees: [21600, 86400],
  // Official hero builds; their item/rune/enchantment rows are embedded in the select (tagged via the embedded tables).
  item_builds: [21600, 86400],
  // Admin-imported stats: refresh every 6 hours.
  hero_stats: [21600, 86400],
  // Admin-managed reference data, RLS public read using (true): rank icons, lane matchups, pro tournaments, guide categories.
  rank_assets: [21600, 86400],
  matchups: [21600, 86400],
  pro_sources: [21600, 86400],
  guide_categories: [21600, 86400],
  // Published community guides are dynamic; keep a short edge TTL because author publishes do not trigger admin purges.
  guides: [300, 1800],
  // Official (admin-curated) tier lists. Community/user tier lists live in other tables and are never proxied.
  tier_lists: [300, 1800],
  tier_list_entries: [300, 1800],
};

// Workers Cache (tiered, purged globally by tag). Long on purpose: freshness comes from the admin purge, the TTL is only a
// safety net in case a purge is missed. Browsers still get max-age=0, so a purge reaches every visitor on their next request.
const EDGE_TTL = 604800; // 7 days
const EDGE_SWR = 86400;
const EDGE_TABLE_TTL: Record<string, [number, number]> = { guides: [300, 1800] };
const ANNOUNCEMENT_EDGE_TTL = 86400; // still cut at the next scheduled start/end (boundary TTL below)
// Maintenance window: one hour at most, also cut at the next start/end. Short on purpose (it costs ~24 rpc calls a day): if an
// admin's purge is ever missed, visitors still see a newly scheduled window within the hour.
const MAINTENANCE_TTL_SECONDS = 60; // legacy per-data-center cache
const MAINTENANCE_EDGE_TTL = 3600;
// Purge targets: every proxied table plus the announcement and maintenance snapshots. Tags are "sb" (everything) and "sb-<table>".
const PURGEABLE = new Set([...Object.keys(PROXY_TTL), "announcements", "maintenance"]);
const MAX_PURGE_TABLES = 20;
const JWT_SHAPE = /^[A-Za-z0-9_-]{2,2048}\.[A-Za-z0-9_-]{2,4096}\.[A-Za-z0-9_-]{2,1024}$/;

// /api/sb?t=hero_videos&slug=<slug>: the Supabase Edge Function hero-videos (YouTube search, cached 24 h in hero_video_cache),
// called by the Worker with the publishable key (the function is deployed with verify_jwt = false). A fresh result is kept
// 12 h at the edge; a stale fallback or "not configured / unavailable" only 10 minutes so it retries soon.
const HERO_SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HERO_VIDEOS_TTL = 43200;
const HERO_VIDEOS_SWR = 86400;
const HERO_VIDEOS_RETRY_TTL = 600;

function workersCacheOn(env: Env): boolean {
  return env.WORKERS_CACHE === "on";
}

// Cache tags of one proxied read: the table itself plus every other proxied table embedded in `select`
// (e.g. hero_counters?select=...,counter_hero:heroes!fk(...) is also tagged sb-heroes, so renaming a hero purges it too).
export function tagsForQuery(table: string, query: string): string[] {
  const tags = new Set(["sb", `sb-${table}`]);
  let select = "";
  try {
    select = new URLSearchParams(query).get("select") ?? "";
  } catch {
    select = "";
  }
  for (const other of Object.keys(PROXY_TTL)) {
    if (other !== table && new RegExp(`(^|[,(:!])${other}[!(]`).test(select)) tags.add(`sb-${other}`);
  }
  return [...tags];
}

// Body: { "purge": "all" } or { "purge": ["tier_list_entries", "announcements", ...] }. Returns null when invalid.
export function purgeTags(body: unknown): string[] | null {
  const purge = (body as { purge?: unknown } | null)?.purge;
  if (purge === "all") return ["sb"];
  if (!Array.isArray(purge) || purge.length === 0 || purge.length > MAX_PURGE_TABLES) return null;
  if (!purge.every((t) => typeof t === "string" && PURGEABLE.has(t))) return null;
  return [...new Set(purge.map((t) => `sb-${t}`))];
}

function edgeCached(response: Response, ttl: number, swr: number, tags: string[]): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "public, max-age=0");
  headers.set("cloudflare-cdn-cache-control", `public, max-age=${ttl}${swr > 0 ? `, stale-while-revalidate=${swr}` : ""}`);
  headers.set("cache-tag", tags.join(","));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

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

// maxTtl: 60 s for the legacy per-data-center cache, ANNOUNCEMENT_EDGE_TTL with Workers Cache. Either way the TTL is cut at the
// next scheduled start/end, so a scheduled announcement still appears/disappears on time without a purge.
// The snapshot also carries the maintenance row (rpc get_maintenance): every visit reads both, so one request instead of two. Its TTL
// is also capped by maintenanceMaxTtl and the maintenance window's start/end. If only the maintenance read fails, the announcements
// are still served with `maintenance: null` (cached 60 s at most) and the site falls back to /api/sb?t=maintenance_snapshot.
async function announcementSnapshot(env: Env, maxTtl = ANNOUNCEMENT_TTL_SECONDS, maintenanceMaxTtl = maxTtl): Promise<Response> {
  const maintenance = loadMaintenanceRow(env);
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
    ? maxTtl
    : Math.floor((nextChange - serverNow - (Date.now() - startedAt)) / 1000) - 1;
  const loaded = await maintenance;
  const row = "row" in loaded ? loaded.row : null;
  const maintenanceCap = row ? maintenanceTtl(row, Date.now() - startedAt, maintenanceMaxTtl) : MAINTENANCE_TTL_SECONDS;
  const ttl = Math.max(0, Math.min(maxTtl, boundaryTtl, maintenanceCap));
  return json(200, {
    items,
    schedule: { serverNow: schedule.server_now, nextChange: schedule.next_change ?? null },
    maintenance: row,
  }, ttl > 0 ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=0` : "no-store");
}

export type MaintenanceRow = {
  enabled: boolean;
  starts_at: string | null;
  ends_at: string | null;
  message: string;
  eta_note: string;
  server_now: string;
};

const optionalTime = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : undefined;

// rpc get_maintenance returns one row (or a one-row array). Only the known columns pass through; anything malformed = null.
export function parseMaintenanceRow(data: unknown): MaintenanceRow | null {
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  if (!row || typeof row !== "object") return null;
  const startsAt = optionalTime(row.starts_at);
  const endsAt = optionalTime(row.ends_at);
  if (typeof row.enabled !== "boolean" || startsAt === undefined || endsAt === undefined) return null;
  if (typeof row.message !== "string" || typeof row.eta_note !== "string") return null;
  if (typeof row.server_now !== "string" || !Number.isFinite(Date.parse(row.server_now))) return null;
  return {
    enabled: row.enabled,
    starts_at: startsAt,
    ends_at: endsAt,
    message: row.message,
    eta_note: row.eta_note,
    server_now: row.server_now,
  };
}

// Seconds this row may be cached: maxTtl, but ending 1 s before the next start/end so the first read after a boundary is fresh.
// The config itself does not change at a boundary; the cut only keeps server_now close even if a cache dropped the Age header.
export function maintenanceTtl(row: MaintenanceRow, elapsedMs: number, maxTtl: number): number {
  const now = Date.parse(row.server_now);
  let next: number | null = null;
  if (row.enabled && row.starts_at !== null && row.ends_at !== null) {
    const start = Date.parse(row.starts_at);
    const end = Date.parse(row.ends_at);
    if (end > start) next = now < start ? start : now < end ? end : null;
  }
  const boundaryTtl = next === null ? maxTtl : Math.floor((next - now - elapsedMs) / 1000) - 1;
  return Math.max(0, Math.min(maxTtl, boundaryTtl));
}

// rpc get_maintenance with the publishable key. Never throws: a failure is the error Response to send (already logged).
async function loadMaintenanceRow(env: Env): Promise<{ row: MaintenanceRow } | { error: Response }> {
  const headers = supabaseHeaders(env.SUPABASE_ANON_KEY);
  headers.set("content-type", "application/json");
  let upstream: Response;
  try {
    upstream = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/get_maintenance`, {
      method: "POST", headers, body: "{}", signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    logProxyError("maintenance:fetch", { event: "maintenance_source_error", reason: errorName(error) });
    return { error: plain(502, "Maintenance source unavailable") };
  }
  if (!upstream.ok) {
    logProxyError(`maintenance:${upstream.status}`, { event: "maintenance_source_error", status: upstream.status });
    return { error: plain(502, "Maintenance source unavailable") };
  }
  let data: unknown = null;
  try {
    data = await upstream.json();
  } catch {
    data = null;
  }
  const row = parseMaintenanceRow(data);
  if (!row) {
    logProxyError("maintenance:invalid", { event: "maintenance_invalid_response", reason: "shape" });
    return { error: plain(502, "Invalid maintenance response") };
  }
  return { row };
}

// /api/sb?t=maintenance_snapshot: the public maintenance window, the same row for every visitor. The client adds the response's
// Age to server_now. An admin save/disable purges it (tag sb-maintenance). The site normally gets this row inside the announcement
// snapshot; this endpoint is its fallback.
async function maintenanceSnapshot(env: Env, maxTtl: number): Promise<Response> {
  const startedAt = Date.now();
  const loaded = await loadMaintenanceRow(env);
  if ("error" in loaded) return loaded.error;
  const ttl = maintenanceTtl(loaded.row, Date.now() - startedAt, maxTtl);
  return json(200, loaded.row, ttl > 0 ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=0` : "no-store");
}

// s-maxage of a response this Worker built, or 0 (no-store / error / missing).
function sMaxAge(response: Response): number {
  const m = /s-maxage=(\d+)/.exec(response.headers.get("cache-control") ?? "");
  return response.ok && m ? Number(m[1]) : 0;
}

const MAX_PUBLIC_RESPONSE_BYTES = 4_000_000;

async function readResponseTextBounded(response: Response, maxBytes = MAX_PUBLIC_RESPONSE_BYTES): Promise<string | null> {
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

async function loadTable(env: Env, table: string, query: string, ttl: number, swr: number): Promise<Response> {
  try {
    const upstream = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/${table}?${query}`, {
      headers: supabaseHeaders(env.SUPABASE_ANON_KEY),
    });
    const body = await readResponseTextBounded(upstream);
    if (body === null) return plain(502, "Upstream response too large");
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
}

async function loadHeroVideos(env: Env, slug: string): Promise<Response> {
  try {
    const upstream = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/hero-videos`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, "content-type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ slug }),
      signal: AbortSignal.timeout(15000),
    });
    const text = await upstream.text();
    let body: { status?: unknown; stale?: unknown } | null = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    if (!upstream.ok || typeof body?.status !== "string") {
      if (upstream.status !== 404) {
        logProxyError(`hero_videos:${upstream.status}`, { event: "hero_videos_error", status: upstream.status });
      }
      return json(upstream.status === 404 ? 404 : 502, { error: upstream.status === 404 ? "hero not found" : "videos unavailable" });
    }
    const fresh = body.status === "ok" && body.stale === false;
    const ttl = fresh ? HERO_VIDEOS_TTL : HERO_VIDEOS_RETRY_TTL;
    return new Response(text, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${fresh ? HERO_VIDEOS_SWR : 0}`,
      },
    });
  } catch (error) {
    logProxyError("hero_videos", { event: "hero_videos_error", reason: errorName(error) });
    return plain(502, "Videos unavailable");
  }
}

async function handleHeroVideos(request: Request, env: Env, url: URL): Promise<Response> {
  const slug = url.searchParams.get("slug") ?? "";
  if (url.searchParams.has("q") || !HERO_SLUG.test(slug)) return plain(400, "Bad slug");
  if (!workersCacheOn(env)) return cachedPublicRead(request, HERO_VIDEOS_TTL, HERO_VIDEOS_SWR, () => loadHeroVideos(env, slug));
  const response = await loadHeroVideos(env, slug);
  const ttl = sMaxAge(response);
  return ttl > 0 ? edgeCached(response, ttl, ttl === HERO_VIDEOS_TTL ? HERO_VIDEOS_SWR : 0, ["sb", "sb-hero_videos"]) : response;
}

async function handleApiSb(request: Request, env: Env, ctx?: Ctx): Promise<Response> {
  if (request.method === "POST") return handlePurge(request, env, ctx);
  if (request.method !== "GET") return plain(405, "Method not allowed", { allow: "GET, POST" });
  const url = new URL(request.url);
  const table = url.searchParams.get("t") ?? "";
  const query = url.searchParams.get("q") ?? "";
  const edge = workersCacheOn(env);
  if (table === "hero_videos") return handleHeroVideos(request, env, url);
  if (table === "announcement_snapshot") {
    if (query) return plain(400, "Unexpected query");
    if (!edge) return cachedPublicRead(request, ANNOUNCEMENT_TTL_SECONDS, 0, () => announcementSnapshot(env));
    // Workers Cache sits in front of this Worker; caches.default is skipped so a purge can never be undone by a stale local copy.
    const response = await announcementSnapshot(env, ANNOUNCEMENT_EDGE_TTL, MAINTENANCE_EDGE_TTL);
    const ttl = sMaxAge(response);
    return ttl > 0 ? edgeCached(response, ttl, 0, ["sb", "sb-announcements", "sb-maintenance"]) : response;
  }
  if (table === "maintenance_snapshot") {
    if (query) return plain(400, "Unexpected query");
    if (!edge) return cachedPublicRead(request, MAINTENANCE_TTL_SECONDS, 0, () => maintenanceSnapshot(env, MAINTENANCE_TTL_SECONDS));
    const response = await maintenanceSnapshot(env, MAINTENANCE_EDGE_TTL);
    const ttl = sMaxAge(response);
    return ttl > 0 ? edgeCached(response, ttl, 0, ["sb", "sb-maintenance"]) : response;
  }
  if (!Object.prototype.hasOwnProperty.call(PROXY_TTL, table)) return plain(403, "Table not allowed");
  if (!query || query.length > MAX_QUERY || BAD_QUERY.test(query) || !isPostgrestReadQuery(query)) return plain(400, "Bad query");
  const boundedQuery = boundedPublicQuery(table, query);
  if (!boundedQuery) return plain(400, "Row limit exceeds the public proxy cap");
  const [ttl, swr] = PROXY_TTL[table];
  if (!edge) return cachedPublicRead(request, ttl, swr, () => loadTable(env, table, boundedQuery, ttl, swr));
  const response = await loadTable(env, table, boundedQuery, ttl, swr);
  const [tableTtl, tableSwr] = EDGE_TABLE_TTL[table] ?? [EDGE_TTL, EDGE_SWR];
  return response.ok ? edgeCached(response, tableTtl, tableSwr, tagsForQuery(table, boundedQuery)) : response;
}

async function readRequestJsonBounded(request: Request, maxBytes: number): Promise<{ ok: true; value: unknown } | { ok: false; reason: "too_large" | "invalid" }> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, reason: "too_large" };
  if (!request.body) return { ok: false, reason: "invalid" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); return { ok: false, reason: "too_large" }; }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: "invalid" };
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) }; }
  catch { return { ok: false, reason: "invalid" }; }
}

// POST /api/sb with { purge: "all" | string[] } and the admin's own Supabase access token. Reuses the existing /api/sb route,
// so no new Cloudflare route is needed. Only admins (Supabase rpc is_admin with their token) may purge; nothing is cached here.
async function handlePurge(request: Request, env: Env, ctx?: Ctx): Promise<Response> {
  if (!workersCacheOn(env) || typeof ctx?.cache?.purge !== "function") return json(501, { ok: false, error: "cache_disabled" });
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!JWT_SHAPE.test(token) || token === env.SUPABASE_ANON_KEY) return json(401, { ok: false, error: "unauthorized" });
  const parsed = await readRequestJsonBounded(request, 8_192);
  if (!parsed.ok) return json(parsed.reason === "too_large" ? 413 : 400, { ok: false, error: parsed.reason === "too_large" ? "payload_too_large" : "bad_request" });
  const body = parsed.value;
  const tags = purgeTags(body);
  if (!tags) return json(400, { ok: false, error: "bad_request" });

  let isAdmin = false;
  try {
    const upstream = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/is_admin`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, "content-type": "application/json", Accept: "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(5000),
    });
    isAdmin = upstream.ok && (await upstream.json()) === true;
  } catch (error) {
    logProxyError("purge:auth", { event: "cache_purge_auth_error", reason: errorName(error) });
    return json(502, { ok: false, error: "auth_unavailable" });
  }
  if (!isAdmin) return json(403, { ok: false, error: "forbidden" });

  let result: PurgeResult;
  try {
    result = await ctx.cache.purge({ tags });
  } catch (error) {
    logProxyError("purge:call", { event: "cache_purge_error", reason: errorName(error) });
    return json(502, { ok: false, error: "purge_failed" });
  }
  if (!result?.success) {
    const first = result?.errors?.[0];
    const rateLimited = /rate/i.test(first?.message ?? "");
    logProxyError("purge:result", { event: "cache_purge_failed", code: first?.code ?? 0, rateLimited: rateLimited ? 1 : 0 });
    return json(rateLimited ? 429 : 502, { ok: false, error: rateLimited ? "rate_limited" : "purge_failed" });
  }
  return json(200, { ok: true, tags });
}

// Headers that change what PostgREST returns for the same URL (CSV / single object / a row range / count / another schema).
// caches.default is keyed by URL only, so a request carrying any of them must never fill or read the shared copy:
// one `Accept: text/csv` or `Range: 0-0` request would otherwise be served to every visitor of that data center for hours.
const VARIANT_HEADERS = ["range", "range-unit", "prefer", "accept-profile", "content-profile"];

// True when the request asks for the one variant the cache stores: a plain JSON array (supabase-js sends no Accept, so the
// browser adds */*). Exported for tests.
export function isPlainAnonVariant(headers: Headers): boolean {
  if (VARIANT_HEADERS.some((name) => headers.has(name))) return false;
  const accept = (headers.get("accept") ?? "").trim().toLowerCase();
  return accept === "" || accept === "*/*" || accept === "application/json";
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
    (!headers.has("authorization") || headers.get("authorization") === `Bearer ${env.SUPABASE_ANON_KEY}`) &&
    isPlainAnonVariant(headers);
  const [cacheTtl, cacheSwr] = PROXY_TTL[table] ?? [300, 1800];
  // A cached read is fetched with fixed headers, so nothing the caller sent can shape the copy other visitors receive.
  const upstreamHeaders = isPublicAnonRead ? supabaseHeaders(env.SUPABASE_ANON_KEY) : headers;
  if (isPublicAnonRead) {
    const rawQuery = incoming.search.slice(1);
    if (rawQuery.length > MAX_QUERY || !isPostgrestReadQuery(rawQuery)) return plain(400, "Bad public query");
    const bounded = boundedPublicQuery(table, rawQuery);
    if (!bounded) return plain(400, "Row limit exceeds the public proxy cap");
    target.search = bounded;
  }
  const load = async () => {
    try {
      const upstream = await fetch(target, {
        method: request.method,
        headers: upstreamHeaders,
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
      if (isPublicAnonRead && upstream.ok) {
        responseHeaders.set("cache-control", `public, max-age=0, s-maxage=${cacheTtl}, stale-while-revalidate=${cacheSwr}`);
        const body = await readResponseTextBounded(upstream);
        if (body === null) return plain(502, "Upstream response too large");
        return new Response(body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
      }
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
  const response = isPublicAnonRead ? await cachedPublicRead(request, cacheTtl, cacheSwr, load) : await load();
  // Workers Cache keys ignore Authorization, so pass-through responses (user data, RPCs, the anon fallback reads) must never be
  // stored there. Their own per-data-center caches.default copy above is unchanged; only what leaves the Worker is marked private.
  return workersCacheOn(env) ? privateCopy(response) : response;
}

function privateCopy(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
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
  async fetch(request: Request, env: Env, ctx?: Ctx): Promise<Response> {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return plain(503, "Proxy is not configured");
    const path = new URL(request.url).pathname;
    if (path === "/api/sb") return handleApiSb(request, env, ctx);
    if (path === "/api/public-visitors") return handlePublicVisitors(request, env);
    if (path === "/api/public-stats") return handlePublicStats(request, env);
    if (path === "/api/public-sponsors") return handlePublicSponsors(request, env);
    if (path.startsWith("/sb-rest/")) return handleSbRest(request, env);
    return plain(404, "Not found");
  },
};
