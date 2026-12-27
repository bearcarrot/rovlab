import type { SupabaseClient } from "@supabase/supabase-js";
import { createThinClient } from "@/lib/supabaseClient";
import { proxyUrlFor, acceptsPlainJson, shouldFallbackToDirectSupabase, shouldFallbackPublicProxy } from "@/lib/restProxy";
import { isCacheBypassed } from "@/lib/ttlCache";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

const REST_BASE = `${url ?? ""}/rest/v1/`;

// Cloudflare Pages branch previews have no /sb-rest or /api/sb proxy routes.
// Use Supabase directly on *.pages.dev; the Preview origin is explicitly CORS-allowlisted.
function isCloudflarePagesPreview(): boolean {
  return typeof window !== "undefined" && window.location.hostname.endsWith(".pages.dev");
}

// Every other PostgREST call goes through the same-origin `/sb-rest/*` proxy in production.
// If Cloudflare's Worker/Pages proxy is unavailable, Pages may return the SPA HTML shell (200).
// That response proves the request never reached PostgREST, so it is safe to retry directly against Supabase,
// including writes. Reads may also retry on 429/5xx. Never retry a write after an ambiguous API error.
function restFetch(input: string, init?: RequestInit): Promise<Response> {
  if (!import.meta.env.PROD || isCloudflarePagesPreview() || !input.startsWith(REST_BASE)) return fetch(input, init);
  const method = (init?.method ?? "GET").toUpperCase();
  return fetch("/sb-rest/" + input.slice(REST_BASE.length), init).then(
    async (res) => await shouldFallbackToDirectSupabase(res, method) ? fetch(input, init) : res,
    (e) => {
      if (method === "GET" || method === "HEAD") return fetch(input, init);
      throw e;
    },
  );
}
// Public reads of a few shared tables (hero list, stats, tier lists, draft relations, balance changes) go through /api/sb, an edge
// handler whose responses Vercel's CDN keeps for several minutes, so Supabase serves a cache miss instead of every visitor.
// For logged-out visitors (Authorization = anon key) and for signed-in non-admins: every proxied table is `using (true)` for all roles,
// so the rows are the same for everyone. Admins (cache bypass, see useIsAdmin) always go direct so they see their own edits. Production builds only.
// Unavailable/non-JSON proxy responses (429/5xx, Pages SPA HTML, network error) fall back directly; JSON authorization/validation errors stay intact.
function fetchPublic(input: string, init?: RequestInit): Promise<Response> {
  try {
    if (import.meta.env.PROD && !isCloudflarePagesPreview() && (!init?.method || init.method === "GET")) {
      const h = new Headers(init?.headers);
      const auth = h.get("authorization") ?? "";
      if (auth === `Bearer ${anonKey}` || (auth.startsWith("Bearer ") && !isCacheBypassed())) {
        const proxy = proxyUrlFor(input, REST_BASE, h);
        if (proxy) {
          return fetch(proxy, { headers: { Accept: "application/json" }, signal: init?.signal ?? undefined }).then(
            (res) => (shouldFallbackPublicProxy(res) ? fetch(input, init) : res),
            () => fetch(input, init),
          );
        }
      }
    }
  } catch {
    // fall through to a direct request
  }
  return restFetch(input, init);
}

// คำขอข้อมูลอ้างอิงของหน้าแรกถูกยิงล่วงหน้าจากสคริปต์ใน index.html (window.__earlyFetch) ตั้งแต่ parse HTML
// ที่นี่หยิบผลมาใช้ "ครั้งเดียว" เมื่อ URL ตรงเป๊ะ + เป็น GET + Accept ตรง + ยังไม่ login (Authorization = anon key)
// (index.html ยิงผ่าน /api/sb แต่เก็บผลโดยใช้ URL ตรงของ Supabase เป็น key — ดู fetchPublic ด้านบน)
// อย่างอื่น (ไม่ตรง/เก่าเกิน 15 วิ/prefetch พลาด) ตกกลับไปใช้ fetch ปกติ จึงไม่เปลี่ยนพฤติกรรมของแอป
type Early = { p: Promise<Response>; t: number };
const EARLY_MAX_AGE_MS = 15_000;

const earlyAwareFetch: typeof fetch = (input, init) => {
  try {
    const store = (window as unknown as { __earlyFetch?: Record<string, Early> }).__earlyFetch;
    if (store && typeof input === "string" && (!init?.method || init.method === "GET")) {
      const hit = store[input];
      if (hit) {
        delete store[input];
        const h = new Headers(init?.headers);
        if (Date.now() - hit.t < EARLY_MAX_AGE_MS && acceptsPlainJson(h) && h.get("authorization") === `Bearer ${anonKey}`) {
          return hit.p.then(
            (res) => shouldFallbackPublicProxy(res) ? fetch(input, init) : res,
            () => fetch(input, init),
          );
        }
      }
    }
  } catch {
    // fall through to a normal request
  }
  return typeof input === "string" ? fetchPublic(input, init) : fetch(input, init);
};

// Falls back to a dummy client when env vars are missing so the app can still
// run (auth-gated features show a "not configured" state instead of crashing).
// Fill .env with real values from your Supabase project to activate auth/favorites.
// Thin client (src/lib/supabaseClient.ts): auth + PostgREST + Edge Functions only, same storage key and headers as
// supabase-js createClient(), without Realtime/Storage (unused here, ~27 kB gzip).
export const supabase: SupabaseClient = isSupabaseConfigured
  ? createThinClient(url!, anonKey!, { fetch: earlyAwareFetch })
  : createThinClient("https://placeholder.supabase.co", "placeholder-anon-key");
