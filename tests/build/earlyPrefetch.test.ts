import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Run: node --experimental-strip-types --test tests/build/earlyPrefetch.test.ts
// index.html prefetches the Home page's public reads while the JS bundle loads, and src/lib/supabase.ts reuses a result only when
// the URL is byte-for-byte the one supabase-js builds. postgrest-js select() strips whitespace (outside quotes), so a select written
// "id, slug" in the prefetch never matched and every Home landing fetched the same rows twice. This runs the real inline script and
// compares its URLs with the URLs postgrest-js builds from the column strings in the services.

const BASE = "https://project.supabase.co";
const html = readFileSync("index.html", "utf8");
const src = (path: string) => readFileSync(path, "utf8");

const script = html.match(/<script>\s*\/\/ PSI:[\s\S]*?\n(\s*\(function \(\) \{[\s\S]*?\}\)\(\);)\s*<\/script>/)?.[1];

// postgrest-js 2.x select(): whitespace outside double quotes is removed before it is written to the URL.
const clean = (columns: string) => {
  let quoted = false;
  return columns.split("").map((c) => {
    if (/\s/.test(c) && !quoted) return "";
    if (c === '"') quoted = !quoted;
    return c;
  }).join("");
};
const pg = (table: string, select: string, rest: [string, string][]) => {
  const u = new URL(`${BASE}/rest/v1/${table}`);
  u.searchParams.set("select", clean(select));
  for (const [k, v] of rest) u.searchParams.append(k, v);
  return u.toString();
};

// Column strings exactly as the services pass them to .select().
const heroListCols = /const HERO_LIST_COLS = "([^"]+)"/.exec(src("src/services/heroes.ts"))![1];
const statsCols = /\.from\("hero_stats"\)\s*\.select\("([^"]+)"\)/.exec(src("src/services/heroes.ts"))![1];
const balanceCols = /\.from\("hero_balance_changes"\)\s*\.select\("([^"]+)"\)\s*\.gte\("changed_at"/.exec(src("src/services/balance.ts"))![1];
const patchCols = /\.from\("patches"\)\s*\.select\("([^"]+)"\)/.exec(src("src/services/meta.ts"))![1];
const listCols = /\.from\("tier_lists"\)\s*\.select\("([^"]+)"\)/.exec(src("src/services/tierlist.ts"))![1];
const entryCols = /\.from\("tier_list_entries"\)\s*\.select\("([^"]+)"\)/.exec(src("src/services/tierlist.ts"))![1];
const recentDays = Number(/const RECENT_DAYS = (\d+)/.exec(src("src/services/balance.ts"))![1]);

async function runPrefetch(): Promise<string[]> {
  const fetched: string[] = [];
  const reply = (url: string) => {
    fetched.push(url);
    const table = new URL(url, "https://rovlab.app").searchParams.get("t");
    const rows = table === "patches" ? [{ id: "p1" }] : table === "tier_lists" ? [{ id: "l1" }, { id: "l2" }] : [];
    return Promise.resolve(Response.json(rows));
  };
  const sandbox: Record<string, unknown> = {
    location: { pathname: "/", search: "" },
    document: { querySelector: (sel: string) => ({ content: sel.includes("sb-url") ? BASE : "sb_publishable_test" }) },
    localStorage: { getItem: () => null },
    fetch: reply,
    URLSearchParams, Date, JSON, Error, String, Promise,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(script!, sandbox);
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  assert.equal(fetched.length, 6, "heroes, balance, patches, hero_stats, tier_lists, tier_list_entries");
  return Object.keys(sandbox.__earlyFetch as Record<string, unknown>);
}

test("the inline prefetch script is found", () => {
  assert.ok(script, "PSI prefetch <script> not found in index.html");
});

test("every prefetched URL is exactly the URL supabase-js builds, so the app reuses it instead of fetching again", async () => {
  const keys = await runPrefetch();
  const cutoff = new Date(Date.now() - recentDays * 86400000).toISOString().slice(0, 10);
  const expected = [
    pg("heroes", heroListCols, [["order", "name.asc"]]),
    pg("hero_balance_changes", balanceCols, [["changed_at", `gte.${cutoff}`], ["order", "changed_at.desc"]]),
    pg("patches", patchCols, [["order", "released_at.desc.nullslast"], ["limit", "1"]]),
    pg("hero_stats", statsCols, [["rank_tier", "eq.all"], ["source_key", "eq.ranked"], ["patch_id", "eq.p1"]]),
    pg("tier_lists", listCols, [["patch_id", "eq.p1"], ["rank_tier", "eq.all"]]),
    pg("tier_list_entries", entryCols, [["tier_list_id", "in.(l1,l2)"]]),
  ];
  assert.deepEqual([...keys].sort(), [...expected].sort());
});

test("the prefetch's own /api/sb requests use the same query string as the app (one edge cache entry, not two)", async () => {
  const fetched: string[] = [];
  const sandbox: Record<string, unknown> = {
    location: { pathname: "/", search: "" },
    document: { querySelector: (sel: string) => ({ content: sel.includes("sb-url") ? BASE : "sb_publishable_test" }) },
    localStorage: { getItem: () => null },
    fetch: (url: string) => { fetched.push(url); return Promise.resolve(Response.json([])); },
    URLSearchParams, Date, JSON, Error, String, Promise,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(script!, sandbox);
  const heroes = fetched.find((u) => u.includes("t=heroes"))!;
  const q = new URL(heroes, "https://rovlab.app").searchParams.get("q")!;
  assert.equal(new URLSearchParams(q).get("select"), clean(heroListCols));
  assert.doesNotMatch(q, /\+|%20/, "no encoded spaces in the prefetched query");
});

test("every /api/sb query the prefetch sends passes the proxy's query-shape check (a refused query would cost a second request)", async () => {
  const { isPostgrestReadQuery } = await import("../../cloudflare/request-proxy/src/query.ts");
  const fetched: string[] = [];
  const sandbox: Record<string, unknown> = {
    location: { pathname: "/", search: "" },
    document: { querySelector: (sel: string) => ({ content: sel.includes("sb-url") ? BASE : "sb_publishable_test" }) },
    localStorage: { getItem: () => null },
    fetch: (url: string) => {
      fetched.push(url);
      const table = new URL(url, "https://rovlab.app").searchParams.get("t");
      const rows = table === "patches" ? [{ id: "p1" }] : table === "tier_lists" ? [{ id: "l1" }, { id: "l2" }] : [];
      return Promise.resolve(Response.json(rows));
    },
    URLSearchParams, Date, JSON, Error, String, Promise,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(script!, sandbox);
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  assert.ok(fetched.length >= 4, `prefetch requests seen: ${fetched.length}`);
  for (const url of fetched) {
    const q = new URL(url, "https://rovlab.app").searchParams.get("q") ?? "";
    assert.equal(isPostgrestReadQuery(q), true, url);
  }
});
