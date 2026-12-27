// Which Supabase reads may go through the CDN-cached /api/sb handler (api/sb.ts) instead of straight to Supabase.
// Only public, read-only tables whose answer is the same for every visitor. Keep in step with PROXY_TTL in api/sb.ts
// (tests/lib/restProxy.test.ts checks they match).
export const PROXY_TABLES = [
  "heroes",
  "hero_stats",
  "hero_counters",
  "hero_synergies",
  "patches",
  "tier_lists",
  "tier_list_entries",
  "hero_balance_changes",
  "hero_abilities",
  "hero_lanes",
  "hero_roles",
  "effect_tag_styles", // skill-tag colours: public read, admin-edited (migration 20261005)
  // Game catalog (คลังข้อมูลเกม / Item Build / guides): RLS "public read" using (true) for anon + authenticated, admin-edited.
  "items",
  "rune",
  "challenger_spells",
  "enchantments",
  "enchantment_trees",
  // Official hero builds (admin-only writes; item_build_items / _rune / _enchantments are read embedded in this query).
  "item_builds",
  // Admin-managed reference data, RLS public read using (true). Every write path purges its tag: rank_assets (services/rankAssets),
  // matchups + guide_categories (AdminEditor), pro_sources (ProStatsImport).
  "rank_assets",
  "matchups",
  "pro_sources",
  "guide_categories",
  "guides", // Published-only RLS; short proxy TTL keeps community publishing fresh.
] as const;

// True when the request wants a plain JSON array. supabase-js sends no Accept header for an ordinary GET read, so the browser's fetch
// adds "*/*" (production Supabase logs, 2026-10-31: nearly every public read arrived as "*/*" and bypassed the proxy). Only
// .single()/.maybeSingle() ask for another type ("application/vnd.pgrst.object+json") and must stay direct.
export function acceptsPlainJson(headers: Headers): boolean {
  const accept = (headers.get("accept") ?? "").trim().toLowerCase();
  return accept === "" || accept === "*/*" || accept === "application/json";
}

// `input` is the full PostgREST URL supabase-js is about to fetch, `restBase` is `<supabase url>/rest/v1/`.
// Returns the same-origin /api/sb URL, or null when the request must go straight to Supabase: another table, a response shape
// other than a plain JSON array (.single()/.maybeSingle() send another Accept), or count/range requests.
export function proxyUrlFor(input: string, restBase: string, headers: Headers): string | null {
  if (!input.startsWith(restBase)) return null;
  const rest = input.slice(restBase.length);
  const q = rest.indexOf("?");
  if (q < 1) return null;
  const table = rest.slice(0, q);
  if (!(PROXY_TABLES as readonly string[]).includes(table)) return null;
  if (!acceptsPlainJson(headers)) return null;
  if (headers.has("prefer") || headers.has("range")) return null;
  return `/api/sb?t=${table}&q=${encodeURIComponent(rest.slice(q + 1))}`;
}

// When the Cloudflare request-proxy Worker reaches its Free daily limit, Pages serves the SPA shell for excluded API paths.
// Preview deployments also intentionally exclude /api/sb and /sb-rest/* from Pages Functions. Depending on the Pages fallback,
// an unhandled path can return HTML, plain-text 404, or the JSON NOT_FOUND response from a catch-all. Those responses prove
// PostgREST did not process the request, so retry directly against Supabase. Reads may also retry on 429/5xx; writes only retry
// on unmistakable missing-route responses (HTML or non-JSON 404), never on an ambiguous JSON/API error.
export async function shouldFallbackToDirectSupabase(response: Response, method: string): Promise<boolean> {
  const verb = method.toUpperCase();
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  const htmlFallback = contentType.includes("text/html") && [200, 404, 405].includes(response.status);
  const missingRoute = response.status === 404 && !contentType.includes("json");
  if (htmlFallback || missingRoute) return true;

  // Pages may return a JSON NOT_FOUND envelope for an excluded Functions route.
  // Only retry this exact router sentinel; real PostgREST JSON errors (e.g. PGRST202) must remain untouched,
  // especially for POSTs whose outcome must never be guessed.
  if (response.status === 404 && contentType.includes("json")) {
    const body = await response.clone().json().catch(() => null) as
      | { error?: unknown; code?: unknown; message?: unknown }
      | null;
    const marker = [body?.error, body?.code, body?.message].find((v) => typeof v === "string");
    if (marker === "NOT_FOUND") return true;
  }

  if (verb === "GET" || verb === "HEAD") return response.status === 429 || response.status >= 500;
  return false;
}

// /api/sb is a read-only GET proxy. A 404 here means the optional proxy route is absent on Pages
// (or the table/query is genuinely invalid); retrying PostgREST directly preserves the real API result.
export function shouldFallbackPublicProxy(response: Response): boolean {
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  const htmlFallback = contentType.includes("text/html") && [200, 404, 405].includes(response.status);
  return response.status === 404 || response.status === 429 || response.status >= 500 || htmlFallback ||
    (response.ok && !contentType.includes("json"));
}
