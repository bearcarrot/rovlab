import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { PostgrestClient } from "@supabase/postgrest-js";
import handler from "../../cloudflare/request-proxy/src/index.ts";
import { boundedPublicQuery, isPostgrestReadQuery } from "../../cloudflare/request-proxy/src/query.ts";
import { boundedPublicQuery as vercelBoundedPublicQuery, isPostgrestReadQuery as vercelIsPostgrestReadQuery } from "../../api/sb.ts";

// Run: node --experimental-strip-types --test tests/cloudflare/queryShape.test.ts

// The query string exactly as supabase-js builds it (what src/lib/restProxy.ts forwards as `q`).
async function built(run: (db: PostgrestClient) => PromiseLike<unknown>): Promise<string> {
  let url = "";
  const db = new PostgrestClient("https://p.supabase.co/rest/v1", {
    fetch: (async (input: RequestInfo | URL) => {
      url = String(input);
      return Response.json([]);
    }) as typeof fetch,
  });
  await run(db);
  return url.slice(url.indexOf("?") + 1);
}

test("every read form the site uses passes", async () => {
  const queries = await Promise.all([
    built((db) => db.from("heroes").select("id,slug,name,name_th,roles,lanes").order("name")),
    built((db) => db.from("hero_stats").select("*").eq("patch_id", "abc").eq("rank_bucket", "all").order("win_rate", { ascending: false })),
    built((db) => db.from("tier_list_entries").select("hero_id,tier,heroes(slug,name)").in("tier_list_id", ["a", "b"])),
    built((db) => db.from("hero_counters").select("strength,counter_hero:heroes!hero_counters_counter_hero_id_fkey(slug,name)").eq("hero_id", "x")),
    built((db) => db.from("patches").select("id,code,released_at").order("released_at", { ascending: false, nullsFirst: false }).limit(1)),
    built((db) => db.from("item_builds").select("id,item_build_items(phase,sort_order,items(slug))").eq("hero_id", "x").order("sort_order", { referencedTable: "item_build_items" })),
    built((db) => db.from("items").select("*").is("deleted_at", null).not("status", "eq", "hidden").range(0, 99)),
    built((db) => db.from("hero_abilities").select("*").contains("effect_tags", ["stun"]).or("slot.eq.1,slot.eq.2")),
    built((db) => db.from("matchups").select("*").filter("lane", "eq", "mid").ilike("note", "%gank%").gte("score", 3)),
    built((db) => db.from("rune").select("*").match({ color: "red", tier: 3 })),
    built((db) => db.from("guides").select("title,excerpt,content,published_at,patches(code)").eq("status", "published").order("published_at", { ascending: false }).limit(3)),
  ]);
  for (const q of queries) {
    assert.equal(isPostgrestReadQuery(q), true, q);
    assert.equal(vercelIsPostgrestReadQuery(q), true, q);
  }
});

test("cache-busting and malformed parameters are refused", () => {
  for (const q of [
    "select=*&x=1",
    "select=*&_=1733112000000",
    "select=*&cb=abc123",
    "select=*&slug=valhein", // a bare value is not PostgREST filter syntax
    "order=name", // no select
    "select=*&select=id",
    "select=*&limit=ten",
    "select=*&order=name;drop",
    "select=*&or=slot.eq.1",
    "select=*&bad key=eq.1",
    "select=",
    Array.from({ length: 30 }, (_, i) => `c${i}=eq.${i}`).join("&") + "&select=*",
  ]) {
    assert.equal(isPostgrestReadQuery(q), false, q);
    assert.equal(vercelIsPostgrestReadQuery(q), false, q);
  }
});

test("the Worker answers 400 for a cache-busting query without calling Supabase", async () => {
  const previousFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return Response.json([]);
  }) as typeof fetch;
  try {
    const env = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key", WORKERS_CACHE: "on" };
    const res = await handler.fetch(new Request(`https://rovlab.app/api/sb?t=heroes&q=${encodeURIComponent("select=*&x=1")}`), env);
    assert.equal(res.status, 400);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

// Vercel's Edge bundler compiles each api/*.ts to .js and cannot resolve an import that names a .ts file (the 1.5.9 preview failed
// with "referencing unsupported modules"). Node tests import api/sb.ts directly and need the extension, so the check is copied.
test("api/sb.ts holds an exact copy of the Worker's query check", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const worker = read("cloudflare/request-proxy/src/query.ts");
  const workerCode = worker.slice(worker.indexOf("const MAX_PARAMS")).trimEnd();
  const m = /\/\/ --- begin copy of cloudflare\/request-proxy\/src\/query\.ts\n([\s\S]*?)\n\/\/ --- end copy\n/.exec(read("api/sb.ts"));
  assert.ok(m, "copy markers in api/sb.ts");
  assert.equal(m[1], workerCode);
});

test("no Vercel function imports a .ts specifier", () => {
  const walk = (dir: string): string[] =>
    readdirSync(new URL(`../../${dir}`, import.meta.url)).flatMap((name) => {
      const p = `${dir}/${name}`;
      return statSync(new URL(`../../${p}`, import.meta.url)).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
    });
  for (const file of walk("api")) {
    const src = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /^import[^;]*from "\.{1,2}\/[^"]*\.ts";/m, file);
  }
});


test("public proxy applies safe default row caps and rejects oversized limits", () => {
  assert.match(boundedPublicQuery("heroes", "select=id") ?? "", /(?:^|&)limit=1000(?:&|$)/);
  assert.match(boundedPublicQuery("guides", "select=id") ?? "", /(?:^|&)limit=200(?:&|$)/);
  assert.equal(boundedPublicQuery("heroes", "select=id&limit=1001"), null);
  assert.equal(boundedPublicQuery("guides", "select=id&limit=201"), null);
  assert.equal(boundedPublicQuery("heroes", "select=id&limit=100&limit=1000"), null);
  assert.equal(boundedPublicQuery("heroes", "select=id&offset=100001"), null);
  assert.equal(boundedPublicQuery("heroes", "select=id&limit=100"), "select=id&limit=100");
  assert.equal(boundedPublicQuery("heroes", "select=id&limit=0"), "select=id&limit=0");
  for (const [table, query] of [["heroes", "select=id"], ["guides", "select=id"], ["heroes", "select=id&limit=1001"]] as const) {
    assert.equal(vercelBoundedPublicQuery(table, query), boundedPublicQuery(table, query));
  }
});

test("Worker forwards a default row cap and rejects a caller-supplied excessive limit", async () => {
  const previousFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    urls.push(String(input));
    return Response.json([{ id: "hero-1" }]);
  }) as typeof fetch;
  try {
    const env = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key", WORKERS_CACHE: "on" };
    const ok = await handler.fetch(new Request("https://rovlab.app/api/sb?t=heroes&q=select%3Did"), env);
    assert.equal(ok.status, 200);
    assert.equal(new URL(urls[0]).searchParams.get("limit"), "1000");
    const rejected = await handler.fetch(new Request("https://rovlab.app/api/sb?t=heroes&q=select%3Did%26limit%3D1001"), env);
    assert.equal(rejected.status, 400);
    assert.equal(urls.length, 1);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("Worker rejects public Supabase responses larger than the configured byte budget", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("x".repeat(4_000_001), {
    headers: { "content-type": "application/json" },
  })) as typeof fetch;
  try {
    const env = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key", WORKERS_CACHE: "on" };
    const response = await handler.fetch(new Request("https://rovlab.app/api/sb?t=heroes&q=select%3Did"), env);
    assert.equal(response.status, 502);
    assert.match(await response.text(), /too large/i);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
