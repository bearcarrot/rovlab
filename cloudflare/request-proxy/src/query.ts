// Shape check for /api/sb?t=<table>&q=<PostgREST query>, used by the Worker (src/index.ts). The Vercel fallback (api/sb.ts) holds an
// exact copy of everything from MAX_PARAMS down; tests/cloudflare/queryShape.test.ts fails if the two differ.
//
// Every distinct `q` is its own edge cache entry, so junk parameters (`&x=1`, `&_=123`, `&cb=<random>`) turn every request into a
// cache miss that reaches Supabase (Free plan: 5 GB egress a month) and counts against the Worker's 100k requests a day.
// supabase-js only ever builds the forms below, so anything else is refused with 400. The site falls back to a direct request on
// any non-OK proxy answer (src/lib/supabase.ts), so a refused query never breaks a page.
//
// This raises the bar, it is not a full defence: a filter on a real column with a varying value is still a valid, distinct query.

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

