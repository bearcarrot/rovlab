// Read-through CDN cache for public, read-only Supabase data.
// Ordinary table reads use /api/sb?t=<table>&q=<PostgREST query string>.
// Public announcements use /api/sb?t=announcement_snapshot, combining rows + schedule so both
// the Vercel CDN and Cloudflare can cache one consistent public response.
// /api/sb?t=maintenance_snapshot is the public maintenance window (rpc get_maintenance). This file is the fallback when the
// Cloudflare Worker (cloudflare/request-proxy) does not answer /api/sb; keep both in step.

export const config = { runtime: "edge" };

// Query shape check: an exact copy of cloudflare/request-proxy/src/query.ts (from MAX_PARAMS down), which explains why.
// Inlined because Vercel's Edge bundler cannot import a .ts specifier, and node tests import this file directly.
// tests/cloudflare/queryShape.test.ts fails if the two copies differ.
// --- begin copy of cloudflare/request-proxy/src/query.ts
const MAX_PARAMS = 24;
// Column, embedded resource path (item_build_items.order) or JSON path (data->>key).
const KEY = /^[A-Za-z_][A-Za-z0-9_]*(?:(?:\.|->>?)[A-Za-z0-9_]+)*$/;
const RESERVED = new Set(["select", "order", "limit", "offset", "or", "and"]);
const NUMBER = /^\d{1,6}$/;
// <op>[(<modifier>)].<value>, optionally negated: eq.x, not.is.null, in.(a,b), cs.{x}, fts(english).word, eq(any).{a,b}
const FILTER = /^(?:not\.)?(?:eq|neq|gt|gte|lt|lte|like|ilike|match|imatch|in|is|isdistinct|fts|plfts|phfts|wfts|cs|cd|ov|sl|sr|nxr|nxl|adj)(?:\([a-z_]+\))?\./;
// order=name.asc,created_at.desc.nullslast
const ORDER = /^[A-Za-z_][A-Za-z0-9_]*(?:->>?[A-Za-z0-9_]+)*(?:\.(?:asc|desc))?(?:\.(?:nullsfirst|nullslast))?(?:,[A-Za-z_][A-Za-z0-9_]*(?:->>?[A-Za-z0-9_]+)*(?:\.(?:asc|desc))?(?:\.(?:nullsfirst|nullslast))?)*$/;

function reservedName(key: string): string | null {
  const last = key.slice(key.lastIndexOf(".") + 1);
  return RESERVED.has(last) ? last : null;
}

// True when every parameter is one supabase-js would build for a GET read.
export function isPostgrestReadQuery(query: string): boolean {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(query);
  } catch {
    return false;
  }
  let count = 0;
  let selects = 0;
  for (const [key, value] of params) {
    if (++count > MAX_PARAMS || !KEY.test(key)) return false;
    const reserved = reservedName(key);
    if (reserved === "select") {
      if (key !== "select" || ++selects > 1 || value === "") return false;
    } else if (reserved === "limit" || reserved === "offset") {
      if (!NUMBER.test(value)) return false;
    } else if (reserved === "order") {
      if (!ORDER.test(value)) return false;
    } else if (reserved === "or" || reserved === "and") {
      if (!value.startsWith("(") || !value.endsWith(")")) return false;
    } else if (!FILTER.test(value)) {
      return false;
    }
  }
  return selects === 1;
}

const MAX_PUBLIC_ROWS = 1000;
const MAX_GUIDE_ROWS = 200;

export function boundedPublicQuery(table: string, query: string): string | null {
  const params = new URLSearchParams(query);
  const max = table === "guides" ? MAX_GUIDE_ROWS : MAX_PUBLIC_ROWS;
  const limits = params.getAll("limit");
  if (limits.length > 1) return null;
  const rawLimit = limits[0] ?? null;
  if (rawLimit === null) params.set("limit", String(max));
  else {
    if (!NUMBER.test(rawLimit)) return null;
    const limit = Number(rawLimit);
    if (!Number.isSafeInteger(limit) || limit < 0 || limit > max) return null;
  }
  const offsets = params.getAll("offset");
  if (offsets.length > 1) return null;
  if (offsets.length === 1 && (!NUMBER.test(offsets[0]) || Number(offsets[0]) > 100_000)) return null;
  let count = 0;
  for (const _ of params) if (++count > MAX_PARAMS) return null;
  return params.toString();
}
// --- end copy





export const PROXY_TTL: Record<string, [number, number]> = {
  heroes: [1800, 86400],
  hero_stats: [1800, 86400],
  patches: [1800, 86400],
  tier_lists: [1800, 86400],
  tier_list_entries: [1800, 86400],
  hero_balance_changes: [1800, 86400],
  hero_counters: [21600, 86400],
  hero_synergies: [21600, 86400],
  hero_abilities: [21600, 86400],
  hero_lanes: [21600, 86400],
  hero_roles: [21600, 86400],
  effect_tag_styles: [21600, 86400],
  items: [21600, 86400],
  rune: [21600, 86400],
  challenger_spells: [21600, 86400],
  enchantments: [21600, 86400],
  enchantment_trees: [21600, 86400],
  item_builds: [21600, 86400],
  rank_assets: [21600, 86400],
  matchups: [21600, 86400],
  pro_sources: [21600, 86400],
  guide_categories: [21600, 86400],
  guides: [300, 1800],
};

const MAX_QUERY = 2000;
const BAD_QUERY = /[\u0000-\u001f\u007f#]/;
const ANNOUNCEMENT_COLUMNS =
  "id,title,content,media_type,media_url,link_url,link_label,status,priority,is_dismissible,starts_at,ends_at,created_at,updated_at";
const ANNOUNCEMENT_TTL_SECONDS = 60;
const MAINTENANCE_TTL_SECONDS = 60;

type Env = Record<string, string | undefined>;
const readEnv = (): Env => (globalThis as { process?: { env?: Env } }).process?.env ?? {};

const plain = (status: number, body: string, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8", ...extra } });

function supabaseHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = { apikey: key, Accept: "application/json" };
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;
  return headers;
}

const time = (v: unknown): number | null | undefined =>
  v === null ? null : typeof v === "string" && Number.isFinite(Date.parse(v)) ? Date.parse(v) : undefined;

type MaintenanceRow = { enabled: boolean; starts_at: unknown; ends_at: unknown; message: string; eta_note: string; server_now: unknown };

// rpc get_maintenance: the known columns, plus the seconds it may be cached (up to 60 s, ending 1 s before the next start/end).
// null on any failure. Same rule as the Worker.
async function loadMaintenance(base: string, key: string, signal: AbortSignal, startedAt: number): Promise<{ row: MaintenanceRow; ttl: number } | null> {
  try {
    const upstream = await fetch(`${base}/rest/v1/rpc/get_maintenance`, {
      method: "POST", headers: { ...supabaseHeaders(key), "content-type": "application/json" }, body: "{}", signal,
    });
    if (!upstream.ok) return null;
    const data = await upstream.json();
    const r = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
    const now = time(r?.server_now);
    const start = time(r?.starts_at);
    const end = time(r?.ends_at);
    if (!r || typeof r.enabled !== "boolean" || typeof now !== "number" || start === undefined || end === undefined ||
      typeof r.message !== "string" || typeof r.eta_note !== "string") {
      return null;
    }
    let next: number | null = null;
    if (r.enabled && start !== null && end !== null && end > start) next = now < start ? start : now < end ? end : null;
    const boundaryTtl = next === null
      ? MAINTENANCE_TTL_SECONDS
      : Math.floor((next - now - (Date.now() - startedAt)) / 1000) - 1;
    const ttl = Math.max(0, Math.min(MAINTENANCE_TTL_SECONDS, boundaryTtl));
    return { row: { enabled: r.enabled, starts_at: r.starts_at, ends_at: r.ends_at, message: r.message, eta_note: r.eta_note, server_now: r.server_now }, ttl };
  } catch {
    return null;
  }
}

const jsonResponse = (body: unknown, ttl: number) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": ttl > 0 ? `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=0` : "no-store",
    },
  });

// Announcements + schedule + the maintenance row in one response (every visit reads all three). A failed maintenance read
// still serves the announcements, with `maintenance: null`; the site then falls back to t=maintenance_snapshot.
async function announcementSnapshot(base: string, key: string): Promise<Response> {
  const headers = supabaseHeaders(key);
  const ctrl = new AbortController();
  const startedAt = Date.now();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const maintenance = loadMaintenance(base, key, ctrl.signal, startedAt);
    const [itemsResponse, scheduleResponse] = await Promise.all([
      fetch(`${base}/rest/v1/announcements?select=${encodeURIComponent(ANNOUNCEMENT_COLUMNS)}&order=created_at.desc&limit=50`, { headers, signal: ctrl.signal }),
      fetch(`${base}/rest/v1/rpc/get_announcement_schedule`, {
        method: "POST", headers: { ...headers, "content-type": "application/json" }, body: "{}", signal: ctrl.signal,
      }),
    ]);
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
    const m = await maintenance;
    const ttl = Math.max(0, Math.min(ANNOUNCEMENT_TTL_SECONDS, boundaryTtl, m ? m.ttl : MAINTENANCE_TTL_SECONDS));
    return jsonResponse({
      items,
      schedule: { serverNow: schedule.server_now, nextChange: schedule.next_change ?? null },
      maintenance: m ? m.row : null,
    }, ttl);
  } catch {
    return plain(502, "Announcement source unavailable");
  } finally {
    clearTimeout(timer);
  }
}

// Fallback for the maintenance row alone (normally it comes inside the announcement snapshot).
async function maintenanceSnapshot(base: string, key: string): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const m = await loadMaintenance(base, key, ctrl.signal, Date.now());
    if (!m) return plain(502, "Maintenance source unavailable");
    return jsonResponse(m.row, m.ttl);
  } finally {
    clearTimeout(timer);
  }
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

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET") return plain(405, "Method not allowed", { allow: "GET" });
  const url = new URL(request.url);
  const table = url.searchParams.get("t") ?? "";
  const query = url.searchParams.get("q") ?? "";
  const env = readEnv();
  const baseValue = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY;
  if (!baseValue || !key) return plain(503, "Not configured");
  const base = baseValue.replace(/\/+$/, "");

  if (table === "announcement_snapshot") {
    if (query) return plain(400, "Unexpected query");
    return announcementSnapshot(base, key);
  }
  if (table === "maintenance_snapshot") {
    if (query) return plain(400, "Unexpected query");
    return maintenanceSnapshot(base, key);
  }

  if (!Object.prototype.hasOwnProperty.call(PROXY_TTL, table)) return plain(403, "Table not allowed");
  if (!query || query.length > MAX_QUERY || BAD_QUERY.test(query) || !isPostgrestReadQuery(query)) return plain(400, "Bad query");
  const boundedQuery = boundedPublicQuery(table, query);
  if (!boundedQuery) return plain(400, "Row limit exceeds the public proxy cap");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const upstream = await fetch(`${base}/rest/v1/${table}?${boundedQuery}`, { headers: supabaseHeaders(key), signal: ctrl.signal });
    const body = await readResponseTextBounded(upstream);
    if (body === null) return plain(502, "Upstream response too large");
    const type = upstream.headers.get("content-type") ?? "application/json";
    if (!upstream.ok) return new Response(body, { status: upstream.status, headers: { "cache-control": "no-store", "content-type": type } });
    const [maxAge, swr] = PROXY_TTL[table];
    return new Response(body, {
      status: 200,
      headers: { "content-type": type, "cache-control": `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=${swr}` },
    });
  } catch {
    return plain(502, "Upstream unavailable");
  } finally {
    clearTimeout(timer);
  }
}
