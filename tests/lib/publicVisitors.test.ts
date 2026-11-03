import { test } from "node:test";
import assert from "node:assert/strict";
import handler, { bangkokToday, parseVisitors, __resetPublicVisitorsForTests } from "../../api/public-visitors.ts";
import { getVisitorCount, parseVisitorsResponse, __resetAccountCountForTests } from "../../src/services/publicStats.ts";

// Run: node --experimental-strip-types --test tests/lib/publicVisitors.test.ts

const URL_OK = "https://rovlab.app/api/public-visitors";
type Env = Record<string, string | undefined>;
const env = (): Env => (globalThis as unknown as { process: { env: Env } }).process.env;

const cf = (hours: unknown[]) => ({ data: { viewer: { zones: [{ httpRequests1hGroups: hours.map((n) => ({ sum: { pageViews: n } })) }] } } });
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

function withEnv<T>(fn: () => Promise<T>): Promise<T> {
  const saved = { t: env().CF_ANALYTICS_TOKEN, z: env().CF_ZONE_ID };
  const realFetch = globalThis.fetch;
  env().CF_ANALYTICS_TOKEN = "tok";
  env().CF_ZONE_ID = "zone";
  __resetPublicVisitorsForTests();
  __resetAccountCountForTests();
  return fn().finally(() => {
    globalThis.fetch = realFetch;
    env().CF_ANALYTICS_TOKEN = saved.t;
    env().CF_ZONE_ID = saved.z;
  });
}

test("bangkokToday: day starts at 17:00Z of the previous UTC day", () => {
  // 2026-11-03 20:00Z is 2026-11-04 03:00 in Bangkok
  assert.deepEqual(bangkokToday(Date.parse("2026-11-03T20:00:00Z")), { from: "2026-11-03T17:00:00.000Z", day: "2026-11-04" });
  // 2026-11-03 16:59Z is still 2026-11-03 23:59 in Bangkok
  assert.deepEqual(bangkokToday(Date.parse("2026-11-03T16:59:00Z")), { from: "2026-11-02T17:00:00.000Z", day: "2026-11-03" });
});

test("parseVisitors: sums hourly page views, rejects anything malformed", () => {
  assert.equal(parseVisitors(cf([10, 20, 5])), 35);
  assert.equal(parseVisitors(cf([])), 0);
  assert.equal(parseVisitors(cf([1, -1])), null);
  assert.equal(parseVisitors(cf(["1"])), null);
  assert.equal(parseVisitors({ errors: [{ message: "x" }], data: null }), null);
  assert.equal(parseVisitors(null), null);
});

test("handler: sends the token server-side, returns only the number, cached 1h", () =>
  withEnv(async () => {
    let seen: { auth?: string; body?: { variables: { zone: string } } } = {};
    globalThis.fetch = (async (_u: string, init?: RequestInit) => {
      seen = { auth: (init?.headers as Record<string, string>).Authorization, body: JSON.parse(String(init?.body)) };
      return ok(cf([100, 50]));
    }) as typeof fetch;
    const res = await handler(new Request(URL_OK));
    assert.deepEqual(await res.json(), { visitors: 150 });
    assert.match(res.headers.get("cache-control") ?? "", /s-maxage=3600/);
    assert.equal(seen.auth, "Bearer tok");
    assert.equal(seen.body?.variables.zone, "zone");
  }));

test("handler: failure keeps the last good value, backs off, and is never cached when there is none", () =>
  withEnv(async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response("boom", { status: 500 });
    }) as typeof fetch;
    const first = await handler(new Request(URL_OK));
    assert.equal(first.status, 503);
    assert.equal(first.headers.get("cache-control"), "no-store");
    await handler(new Request(URL_OK));
    assert.equal(calls, 1);

    __resetPublicVisitorsForTests();
    globalThis.fetch = (async () => ok(cf([7]))) as typeof fetch;
    await handler(new Request(URL_OK));
    calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      throw new Error("network");
    }) as typeof fetch;
    const res = await handler(new Request(URL_OK));
    assert.deepEqual(await res.json(), { visitors: 7 });
    await handler(new Request(URL_OK));
    assert.equal(calls, 1);
  }));

test("handler: missing config, non-GET and query strings never reach Cloudflare", () =>
  withEnv(async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return ok(cf([1]));
    }) as typeof fetch;
    assert.equal((await handler(new Request(URL_OK, { method: "POST" }))).status, 405);
    assert.equal((await handler(new Request(`${URL_OK}?x=1`))).status, 400);
    delete env().CF_ZONE_ID;
    assert.equal((await handler(new Request(URL_OK))).status, 503);
    assert.equal(calls, 0);
  }));

test("client: zero or malformed hides the section; one request per page load", () =>
  withEnv(async () => {
    assert.equal(parseVisitorsResponse({ visitors: 850 }), 850);
    assert.equal(parseVisitorsResponse({ visitors: 0 }), null);
    assert.equal(parseVisitorsResponse({ visitors: null }), null);
    assert.equal(parseVisitorsResponse(null), null);
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return ok({ visitors: 850 });
    }) as typeof fetch;
    const [a, b] = await Promise.all([getVisitorCount(), getVisitorCount()]);
    assert.deepEqual([a, b], [850, 850]);
    assert.equal(calls, 1);
  }));
