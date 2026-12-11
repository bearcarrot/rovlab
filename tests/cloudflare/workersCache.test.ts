import { test } from "node:test";
import assert from "node:assert/strict";
import handler, {
  isPlainAnonVariant,
  maintenanceTtl,
  parseMaintenanceRow,
  purgeTags,
  tagsForQuery,
  PROXY_TTL as WORKER_TABLES,
  type Ctx,
} from "../../cloudflare/request-proxy/src/index.ts";
import { PROXY_TTL as VERCEL_TABLES } from "../../api/sb.ts";
import { PROXY_TABLES } from "../../src/lib/restProxy.ts";

// Run: node --experimental-strip-types --test tests/cloudflare/workersCache.test.ts

type CacheLike = {
  match: (key: Request) => Promise<Response | undefined>;
  put: (key: Request, response: Response) => Promise<void>;
};

const ON = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key", WORKERS_CACHE: "on" };
const OFF = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
// Three dot-separated segments: passes the Worker's token-shape check. Deliberately not a real-looking JWT (secret scanners).
const ADMIN_JWT = ["header", "payload", "signature"].join(".");
const globals = globalThis as typeof globalThis & { caches?: { default: CacheLike } };

// caches.default that records use; fetch replaced per test; everything restored afterwards.
async function withWorker<T>(run: (used: { match: number; put: number }) => Promise<T>): Promise<T> {
  const previousCache = globals.caches;
  const previousFetch = globalThis.fetch;
  const previousError = console.error;
  const used = { match: 0, put: 0 };
  const stored = new Map<string, Response>();
  globals.caches = {
    default: {
      match: async (key) => { used.match++; return stored.get(key.url)?.clone(); },
      put: async (key, response) => { used.put++; stored.set(key.url, response.clone()); },
    },
  };
  console.error = () => {};
  try {
    return await run(used);
  } finally {
    globals.caches = previousCache;
    globalThis.fetch = previousFetch;
    console.error = previousError;
  }
}

function purgeCtx(result = { success: true }) {
  const calls: { tags: string[] }[] = [];
  const ctx: Ctx = { cache: { purge: async (options) => { calls.push(options); return result; } } };
  return { ctx, calls };
}

const COUNTERS_Q = "select=strength%2Ccounter_hero%3Aheroes%21hero_counters_counter_hero_id_fkey%28slug%2Cname%29&hero_id=eq.abc";

test("tagsForQuery: own table, everything tag, and embedded proxied tables only", () => {
  assert.deepEqual(tagsForQuery("hero_counters", COUNTERS_Q), ["sb", "sb-hero_counters", "sb-heroes"]);
  assert.deepEqual(
    tagsForQuery("hero_balance_changes", "select=id%2Cpatches%28code%29&hero_id=eq.x"),
    ["sb", "sb-hero_balance_changes", "sb-patches"],
  );
  // a column or FK name that merely contains a table name is not an embed
  assert.deepEqual(
    tagsForQuery("hero_synergies", "select=reason%2Cpartner%3Aheroes%21hero_synergies_partner_hero_id_fkey%28slug%29"),
    ["sb", "sb-hero_synergies", "sb-heroes"],
  );
  assert.deepEqual(tagsForQuery("tier_lists", "select=id%2Clane&patch_id=eq.p"), ["sb", "sb-tier_lists"]);
});

test("tagsForQuery: an official build response is purged by edits to any catalog table it embeds", () => {
  const select =
    "id,created_at,source,patches(code,released_at),rune(name,description,icon_url,color)," +
    "item_build_items(phase,reason,sort_order,items(slug)),item_build_rune(quantity,reason,sort_order,rune(name,description,icon_url,color))," +
    "challenger_spells(slug,name,name_th,description,cooldown_seconds,status,icon_url,verified_at)," +
    "item_build_enchantments(selection_type,sort_order,enchantments(slug,name,name_th,description,tier_level,category,status,icon_url,verified_at))";
  const q = new URLSearchParams({ select, hero_id: "eq.abc" }).toString();
  assert.deepEqual(
    tagsForQuery("item_builds", q).sort(),
    ["sb", "sb-challenger_spells", "sb-enchantments", "sb-item_builds", "sb-items", "sb-patches", "sb-rune"].sort(),
  );
});

test("purgeTags: 'all', allowlisted tables, and rejects anything else", () => {
  assert.deepEqual(purgeTags({ purge: "all" }), ["sb"]);
  assert.deepEqual(purgeTags({ purge: ["tier_list_entries", "announcements", "tier_list_entries"] }), [
    "sb-tier_list_entries",
    "sb-announcements",
  ]);
  assert.equal(purgeTags({ purge: ["profiles"] }), null);
  assert.equal(purgeTags({ purge: [] }), null);
  assert.equal(purgeTags({ purge: "heroes" }), null);
  assert.equal(purgeTags({ purge: Array.from({ length: 21 }, () => "heroes") }), null);
  assert.equal(purgeTags(null), null);
});

test("Workers Cache on: table read skips caches.default and carries a long edge TTL, max-age=0 for browsers and tags", () =>
  withWorker(async (used) => {
    let fetches = 0;
    globalThis.fetch = (async () => { fetches++; return Response.json([{ strength: 3 }]); }) as typeof fetch;
    const response = await handler.fetch(new Request(`https://rovlab.app/api/sb?t=hero_counters&q=${encodeURIComponent(COUNTERS_Q)}`), ON);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0");
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=604800, stale-while-revalidate=86400");
    assert.equal(response.headers.get("cache-tag"), "sb,sb-hero_counters,sb-heroes");
    assert.deepEqual(await response.json(), [{ strength: 3 }]);
    assert.equal(fetches, 1);
    assert.deepEqual(used, { match: 0, put: 0 });
  }));

test("Workers Cache on: upstream errors are never cached or tagged", () =>
  withWorker(async () => {
    globalThis.fetch = (async () => new Response("boom", { status: 500 })) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=heroes&q=select%3Did"), ON);
    assert.equal(response.status, 500);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), null);
    assert.equal(response.headers.get("cache-tag"), null);
  }));

// rpc get_maintenance reply used by the announcement snapshot tests (no window scheduled).
const MAINT_OFF = { enabled: false, starts_at: null, ends_at: null, message: "", eta_note: "" };

test("Workers Cache on: announcement snapshot is tagged and still cut at the next scheduled change", () =>
  withWorker(async () => {
    const serverNow = new Date().toISOString();
    const soon = new Date(Date.now() + 120_000).toISOString(); // next start/end in 2 minutes
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("get_maintenance")) return Response.json({ ...MAINT_OFF, server_now: serverNow });
      return url.includes("get_announcement_schedule")
        ? Response.json({ server_now: serverNow, next_change: soon })
        : Response.json([{ id: "a1" }]);
    }) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"), ON);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-tag"), "sb,sb-announcements,sb-maintenance");
    const edge = response.headers.get("cloudflare-cdn-cache-control") ?? "";
    const ttl = Number(/max-age=(\d+)/.exec(edge)?.[1]);
    assert.ok(ttl > 100 && ttl < 120, `ttl ${ttl} should end just before the scheduled change`);
    assert.doesNotMatch(edge, /stale-while-revalidate/);
  }));

test("Workers Cache on: no scheduled change means one hour at the edge (the maintenance cap inside the snapshot)", () =>
  withWorker(async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("get_maintenance")) return Response.json({ ...MAINT_OFF, server_now: new Date().toISOString() });
      return url.includes("get_announcement_schedule")
        ? Response.json({ server_now: new Date().toISOString(), next_change: null })
        : Response.json([]);
    }) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"), ON);
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=3600");
  }));

test("announcement snapshot carries the maintenance row, and a maintenance window's start cuts its TTL", () =>
  withWorker(async () => {
    const now = Date.now();
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url.replace("https://project.supabase.co/rest/v1/", "").split("?")[0]);
      if (url.includes("get_maintenance")) {
        return Response.json([{ enabled: true, starts_at: new Date(now + 90_000).toISOString(), ends_at: new Date(now + 3_600_000).toISOString(),
          message: "ปิดปรับปรุง", eta_note: "", server_now: new Date(now).toISOString(), extra: "dropped" }]);
      }
      return url.includes("get_announcement_schedule")
        ? Response.json({ server_now: new Date(now).toISOString(), next_change: null })
        : Response.json([]);
    }) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"), ON);
    const body = await response.json();
    assert.equal(body.maintenance.enabled, true);
    assert.equal(body.maintenance.extra, undefined);
    const ttl = Number(/max-age=(\d+)/.exec(response.headers.get("cloudflare-cdn-cache-control") ?? "")?.[1]);
    assert.ok(ttl > 70 && ttl < 90, `ttl ${ttl} should end just before the maintenance start`);
    assert.deepEqual(calls.sort(), ["announcements", "rpc/get_announcement_schedule", "rpc/get_maintenance"]);
  }));

test("announcement snapshot: a failed maintenance read still serves announcements, with maintenance null for at most 60 s", () =>
  withWorker(async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("get_maintenance")) return new Response("boom", { status: 500 });
      return url.includes("get_announcement_schedule")
        ? Response.json({ server_now: new Date().toISOString(), next_change: null })
        : Response.json([{ id: "a1" }]);
    }) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"), ON);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.maintenance, null);
    assert.deepEqual(body.items, [{ id: "a1" }]);
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=60");
  }));

test("Workers Cache off: behaviour is unchanged (caches.default, legacy headers, no purge)", () =>
  withWorker(async (used) => {
    globalThis.fetch = (async () => Response.json([{ id: "t" }])) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=tier_lists&q=select%3Did"), OFF);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0, s-maxage=300, stale-while-revalidate=1800");
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), null);
    assert.equal(response.headers.get("cache-tag"), null);
    assert.equal(used.put, 1);

    const { ctx, calls } = purgeCtx();
    const purge = await handler.fetch(
      new Request("https://rovlab.app/api/sb", { method: "POST", headers: { authorization: `Bearer ${ADMIN_JWT}` }, body: '{"purge":"all"}' }),
      OFF,
      ctx,
    );
    assert.equal(purge.status, 501);
    assert.equal(calls.length, 0);
  }));

function purgeRequest(body: string, token: string | null = ADMIN_JWT) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return new Request("https://rovlab.app/api/sb", { method: "POST", headers, body });
}

test("purge: admin token verified with Supabase is_admin, then the tags are purged globally", () =>
  withWorker(async () => {
    const seen: { url: string; auth: string | null; apikey: string | null }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      seen.push({ url: String(input), auth: h.get("authorization"), apikey: h.get("apikey") });
      return Response.json(true);
    }) as typeof fetch;
    const { ctx, calls } = purgeCtx();
    const response = await handler.fetch(purgeRequest('{"purge":["tier_list_entries","tier_lists"]}'), ON, ctx);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, tags: ["sb-tier_list_entries", "sb-tier_lists"] });
    assert.deepEqual(calls, [{ tags: ["sb-tier_list_entries", "sb-tier_lists"] }]);
    assert.deepEqual(seen, [{ url: "https://project.supabase.co/rest/v1/rpc/is_admin", auth: `Bearer ${ADMIN_JWT}`, apikey: "anon-key" }]);
  }));

test("purge: refused without a user token, for the anon key, for bad bodies and for non-admins", () =>
  withWorker(async () => {
    let supabaseCalls = 0;
    globalThis.fetch = (async () => { supabaseCalls++; return Response.json(false); }) as typeof fetch;
    const { ctx, calls } = purgeCtx();
    assert.equal((await handler.fetch(purgeRequest('{"purge":"all"}', null), ON, ctx)).status, 401);
    assert.equal((await handler.fetch(purgeRequest('{"purge":"all"}', "anon-key"), ON, ctx)).status, 401);
    assert.equal((await handler.fetch(purgeRequest('{"purge":["profiles"]}'), ON, ctx)).status, 400);
    assert.equal((await handler.fetch(purgeRequest("not json"), ON, ctx)).status, 400);
    assert.equal(supabaseCalls, 0, "nothing reaches Supabase before the token and body are valid");
    assert.equal((await handler.fetch(purgeRequest('{"purge":"all"}'), ON, ctx)).status, 403);
    assert.equal(supabaseCalls, 1);
    assert.equal(calls.length, 0);
  }));

test("purge: rate limits and missing Workers Cache are reported, not hidden", () =>
  withWorker(async () => {
    globalThis.fetch = (async () => Response.json(true)) as typeof fetch;
    const limited = purgeCtx({ success: false, errors: [{ code: 1234, message: "Rate limited, try again later" }] } as never);
    const r1 = await handler.fetch(purgeRequest('{"purge":"all"}'), ON, limited.ctx);
    assert.equal(r1.status, 429);
    assert.deepEqual(await r1.json(), { ok: false, error: "rate_limited" });
    const r2 = await handler.fetch(purgeRequest('{"purge":"all"}'), ON, {});
    assert.equal(r2.status, 501);
  }));

test("Workers Cache on: /sb-rest pass-through responses leave the Worker as private, no-store", () =>
  withWorker(async () => {
    globalThis.fetch = (async () => Response.json([{ id: "me" }], { headers: { "cache-control": "max-age=60" } })) as typeof fetch;
    const user = await handler.fetch(
      new Request("https://rovlab.app/sb-rest/profiles?select=*", { headers: { apikey: "anon-key", authorization: `Bearer ${ADMIN_JWT}` } }),
      ON,
    );
    assert.equal(user.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await user.json(), [{ id: "me" }]);

    const anonPublic = await handler.fetch(
      new Request("https://rovlab.app/sb-rest/heroes?select=id", { headers: { apikey: "anon-key" } }),
      ON,
    );
    assert.equal(anonPublic.headers.get("cache-control"), "private, no-store");
  }));

test("hero_videos: fresh result calls the function once with the publishable key and is kept 12 h at the edge", () =>
  withWorker(async (used) => {
    const calls: { url: string; method?: string; body?: string; auth: string | null; apikey: string | null }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      calls.push({ url: String(input), method: init?.method, body: String(init?.body), auth: h.get("authorization"), apikey: h.get("apikey") });
      return Response.json({ status: "ok", videos: [{ id: "v1" }], fetchedAt: "2026-12-02T00:00:00Z", stale: false });
    }) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=hero_videos&slug=valhein"), ON);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0");
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=43200, stale-while-revalidate=86400");
    assert.equal(response.headers.get("cache-tag"), "sb,sb-hero_videos");
    assert.equal((await response.json()).videos[0].id, "v1");
    assert.deepEqual(calls, [{
      url: "https://project.supabase.co/functions/v1/hero-videos",
      method: "POST",
      body: '{"slug":"valhein"}',
      auth: null,
      apikey: "anon-key",
    }]);
    assert.deepEqual(used, { match: 0, put: 0 });
  }));

test("hero_videos: stale fallback and not_configured retry after 10 minutes; errors are not cached", () =>
  withWorker(async () => {
    let reply: Response = Response.json({ status: "ok", videos: [], fetchedAt: "x", stale: true });
    globalThis.fetch = (async () => reply.clone()) as typeof fetch;
    const stale = await handler.fetch(new Request("https://rovlab.app/api/sb?t=hero_videos&slug=valhein"), ON);
    assert.equal(stale.headers.get("cloudflare-cdn-cache-control"), "public, max-age=600");

    reply = Response.json({ status: "not_configured" });
    const off = await handler.fetch(new Request("https://rovlab.app/api/sb?t=hero_videos&slug=valhein"), ON);
    assert.equal(off.headers.get("cloudflare-cdn-cache-control"), "public, max-age=600");

    reply = Response.json({ error: "hero not found" }, { status: 404 });
    const missing = await handler.fetch(new Request("https://rovlab.app/api/sb?t=hero_videos&slug=nobody"), ON);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), "no-store");
    assert.equal(missing.headers.get("cache-tag"), null);

    reply = new Response("boom", { status: 500 });
    const broken = await handler.fetch(new Request("https://rovlab.app/api/sb?t=hero_videos&slug=valhein"), ON);
    assert.equal(broken.status, 502);
    assert.equal(broken.headers.get("cache-control"), "no-store");
  }));

test("hero_videos: bad slugs never reach the function", () =>
  withWorker(async () => {
    let calls = 0;
    globalThis.fetch = (async () => { calls++; return Response.json({ status: "ok" }); }) as typeof fetch;
    for (const url of [
      "https://rovlab.app/api/sb?t=hero_videos",
      "https://rovlab.app/api/sb?t=hero_videos&slug=Bad_Slug",
      "https://rovlab.app/api/sb?t=hero_videos&slug=valhein&q=select%3Did",
    ]) {
      assert.equal((await handler.fetch(new Request(url), ON)).status, 400);
    }
    assert.equal(calls, 0);
  }));

test("hero_videos with Workers Cache off uses the legacy per-data-center cache", () =>
  withWorker(async (used) => {
    globalThis.fetch = (async () => Response.json({ status: "ok", videos: [], fetchedAt: "x", stale: false })) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=hero_videos&slug=valhein"), OFF);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0, s-maxage=43200, stale-while-revalidate=86400");
    assert.equal(used.put, 1);
  }));

// ---------------- maintenance snapshot + reference tables (1.5.8) ----------------

const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const MAINT = (over: Record<string, unknown> = {}) => ({
  enabled: false, starts_at: null, ends_at: null, message: "", eta_note: "", server_now: iso(0), ...over,
});

test("Worker, Vercel fallback and client proxy the same tables, including reference tables and published guides", () => {
  const worker = Object.keys(WORKER_TABLES).sort();
  assert.deepEqual(worker, Object.keys(VERCEL_TABLES).sort());
  assert.deepEqual(worker, [...PROXY_TABLES].sort());
  for (const t of ["rank_assets", "matchups", "pro_sources", "guide_categories", "guides"]) assert.ok(worker.includes(t), t);
});

test("purgeTags accepts the maintenance snapshot, reference tables and published guides", () => {
  assert.deepEqual(purgeTags({ purge: ["maintenance", "rank_assets", "matchups", "pro_sources", "guide_categories", "guides"] }), [
    "sb-maintenance", "sb-rank_assets", "sb-matchups", "sb-pro_sources", "sb-guide_categories", "sb-guides",
  ]);
});

test("Workers Cache on: maintenance snapshot calls rpc get_maintenance once with the publishable key, 1 h at the edge", () =>
  withWorker(async (used) => {
    const seen: { url: string; method: string; apikey: string | null; auth: string | null }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      seen.push({ url: String(input), method: init?.method ?? "GET", apikey: h.get("apikey"), auth: h.get("authorization") });
      return Response.json([{ ...MAINT(), extra: "dropped" }]);
    }) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"), ON);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0");
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=3600");
    assert.equal(response.headers.get("cache-tag"), "sb,sb-maintenance");
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), ["enabled", "ends_at", "eta_note", "message", "server_now", "starts_at"]);
    assert.deepEqual(seen.map((s) => [s.url, s.method, s.apikey]), [["https://project.supabase.co/rest/v1/rpc/get_maintenance", "POST", "anon-key"]]);
    assert.deepEqual(used, { match: 0, put: 0 });
  }));

test("Workers Cache on: maintenance snapshot TTL ends just before the window starts / ends", () =>
  withWorker(async () => {
    let row = MAINT({ enabled: true, starts_at: iso(120_000), ends_at: iso(3_600_000) });
    globalThis.fetch = (async () => Response.json(row)) as typeof fetch;
    const upcoming = await handler.fetch(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"), ON);
    const ttl = Number(/max-age=(\d+)/.exec(upcoming.headers.get("cloudflare-cdn-cache-control") ?? "")?.[1]);
    assert.ok(ttl > 100 && ttl < 120, `ttl ${ttl} should end just before the start`);

    row = MAINT({ enabled: true, starts_at: iso(-60_000), ends_at: iso(90_000) });
    const active = await handler.fetch(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"), ON);
    const ttl2 = Number(/max-age=(\d+)/.exec(active.headers.get("cloudflare-cdn-cache-control") ?? "")?.[1]);
    assert.ok(ttl2 > 70 && ttl2 < 90, `ttl ${ttl2} should end just before the end`);
    assert.doesNotMatch(active.headers.get("cloudflare-cdn-cache-control") ?? "", /stale-while-revalidate/);
  }));

test("maintenance snapshot: upstream errors and malformed rows are 502 and never cached; a query is refused", () =>
  withWorker(async () => {
    for (const reply of [new Response("boom", { status: 500 }), Response.json({ enabled: "yes" }), Response.json([])]) {
      globalThis.fetch = (async () => reply.clone()) as typeof fetch;
      const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"), ON);
      assert.equal(response.status, 502);
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("cache-tag"), null);
    }
    const withQuery = await handler.fetch(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot&q=select%3D*"), ON);
    assert.equal(withQuery.status, 400);
  }));

test("maintenance snapshot with Workers Cache off uses the 60 s per-data-center cache", () =>
  withWorker(async (used) => {
    globalThis.fetch = (async () => Response.json(MAINT())) as typeof fetch;
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"), OFF);
    assert.equal(response.headers.get("cache-control"), "public, max-age=0, s-maxage=60, stale-while-revalidate=0");
    assert.equal(used.put, 1);
  }));

test("parseMaintenanceRow / maintenanceTtl edge cases", () => {
  assert.equal(parseMaintenanceRow(null), null);
  assert.equal(parseMaintenanceRow(MAINT({ starts_at: "tomorrow" })), null);
  assert.equal(parseMaintenanceRow(MAINT({ server_now: 5 })), null);
  const ended = parseMaintenanceRow(MAINT({ enabled: true, starts_at: iso(-7_200_000), ends_at: iso(-3_600_000) }))!;
  assert.equal(maintenanceTtl(ended, 0, 3600), 3600); // window over: nothing left to cut at
  const reversed = parseMaintenanceRow(MAINT({ enabled: true, starts_at: iso(60_000), ends_at: iso(30_000) }))!;
  assert.equal(maintenanceTtl(reversed, 0, 3600), 3600); // invalid window is never active
  const imminent = parseMaintenanceRow(MAINT({ enabled: true, starts_at: iso(500), ends_at: iso(3_600_000) }))!;
  assert.equal(maintenanceTtl(imminent, 0, 3600), 0); // under a second to the start: do not cache
});

test("Workers Cache on: the new reference tables are cached a week and tagged", () =>
  withWorker(async () => {
    globalThis.fetch = (async () => Response.json([{ rank_code: "gold" }])) as typeof fetch;
    for (const table of ["rank_assets", "matchups", "pro_sources", "guide_categories"]) {
      const response = await handler.fetch(new Request(`https://rovlab.app/api/sb?t=${table}&q=select%3Did`), ON);
      assert.equal(response.status, 200, table);
      assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=604800, stale-while-revalidate=86400");
      assert.equal(response.headers.get("cache-tag"), `sb,sb-${table}`);
    }
  }));

test("Workers Cache on: published guides use a short edge TTL and their own purge tag", () =>
  withWorker(async () => {
    globalThis.fetch = (async () => Response.json([{ title: "Published guide" }])) as typeof fetch;
    const query = "select=title%2Cexcerpt%2Ccontent&status=eq.published&order=published_at.desc&limit=3";
    const response = await handler.fetch(new Request(`https://rovlab.app/api/sb?t=guides&q=${encodeURIComponent(query)}`), ON);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cloudflare-cdn-cache-control"), "public, max-age=300, stale-while-revalidate=1800");
    assert.equal(response.headers.get("cache-tag"), "sb,sb-guides");
  }));

// Regression (security review 2026-12-02): /sb-rest anonymous reads are cached by URL only, so a request that asks PostgREST for
// another shape of the same URL (CSV, a row range, a count, another schema) must neither fill nor read that shared copy.
for (const [mode, env] of [["on", ON], ["off", OFF]] as const) {
  test(`/sb-rest (Workers Cache ${mode}): an Accept/Range variant cannot poison the shared anonymous copy`, () =>
    withWorker(async (used) => {
      const sent: Headers[] = [];
      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const h = new Headers(init?.headers);
        sent.push(h);
        if ((h.get("accept") ?? "").includes("text/csv")) return new Response("id\n1\n", { headers: { "content-type": "text/csv" } });
        if (h.get("range") === "0-0") return Response.json([{ id: 1 }], { status: 206, headers: { "content-range": "0-0/3" } });
        return Response.json([{ id: 1 }, { id: 2 }, { id: 3 }]);
      }) as typeof fetch;
      const url = "https://rovlab.app/sb-rest/heroes?select=id&order=name.asc";
      const attack = [
        { apikey: "anon-key", accept: "text/csv" },
        { apikey: "anon-key", "range-unit": "items", range: "0-0" },
        { apikey: "anon-key", prefer: "count=exact" },
        { apikey: "anon-key", accept: "application/vnd.pgrst.object+json" },
      ];
      for (const headers of attack) await handler.fetch(new Request(url, { headers }), env);
      assert.equal(used.put, 0, "variant requests never write the shared copy");

      const visitor = await handler.fetch(new Request(url, { headers: { apikey: "anon-key", authorization: "Bearer anon-key" } }), env);
      assert.equal(visitor.status, 200);
      assert.match(visitor.headers.get("content-type") ?? "", /json/);
      assert.equal((await visitor.json()).length, 3, "the visitor gets the full JSON list, not the attacker's variant");
      assert.equal(used.put, 1, "the plain read is cached");

      // The cached fill is fetched with fixed headers: nothing from the caller (cookies, custom headers) reaches the shared copy.
      const fill = sent.at(-1)!;
      assert.equal(fill.get("apikey"), "anon-key");
      assert.equal(fill.get("accept"), "application/json");
      assert.equal(fill.get("range"), null);
    }));
}

test("isPlainAnonVariant: only a plain JSON array request is the cacheable variant", () => {
  assert.equal(isPlainAnonVariant(new Headers()), true);
  assert.equal(isPlainAnonVariant(new Headers({ accept: "*/*" })), true);
  assert.equal(isPlainAnonVariant(new Headers({ accept: "application/json" })), true);
  assert.equal(isPlainAnonVariant(new Headers({ accept: "text/csv" })), false);
  assert.equal(isPlainAnonVariant(new Headers({ accept: "application/vnd.pgrst.object+json" })), false);
  for (const name of ["range", "range-unit", "prefer", "accept-profile", "content-profile"]) {
    assert.equal(isPlainAnonVariant(new Headers({ [name]: "x" })), false, name);
  }
});
