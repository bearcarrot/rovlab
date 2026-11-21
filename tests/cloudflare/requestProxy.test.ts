import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../../cloudflare/request-proxy/src/index.ts";

type CacheLike = {
  match: (key: Request) => Promise<Response | undefined>;
  put: (key: Request, response: Response) => Promise<void>;
};

const env = { SUPABASE_URL: "https://project.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
const globals = globalThis as typeof globalThis & { caches?: { default: CacheLike } };

async function withWorkerGlobals<T>(run: (cache: CacheLike) => Promise<T>): Promise<T> {
  const previousCache = globals.caches;
  const previousFetch = globalThis.fetch;
  const previousLog = console.log;
  const previousError = console.error;
  const stored = new Map<string, Response>();
  const cache: CacheLike = {
    match: async (key) => stored.get(key.url)?.clone(),
    put: async (key, response) => { stored.set(key.url, response.clone()); },
  };
  globals.caches = { default: cache };
  try {
    return await run(cache);
  } finally {
    globals.caches = previousCache;
    globalThis.fetch = previousFetch;
    console.log = previousLog;
    console.error = previousError;
  }
}

const request = () => new Request("https://proxy.rovlab.app/api/sb?t=heroes&q=select%3Did");

test("successful cache miss keeps the response and cache headers without per-request logs", () =>
  withWorkerGlobals(async (cache) => {
    let fetches = 0;
    let puts = 0;
    let logs = 0;
    const originalPut = cache.put;
    cache.put = async (key, response) => { puts++; await originalPut(key, response); };
    globalThis.fetch = (async () => {
      fetches++;
      return Response.json([{ id: "hero-1" }]);
    }) as typeof fetch;
    console.log = () => { logs++; };

    const response = await handler.fetch(request(), env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /s-maxage=21600/);
    assert.deepEqual(await response.json(), [{ id: "hero-1" }]);
    assert.equal(fetches, 1);
    assert.equal(puts, 1);
    assert.equal(logs, 0);
  })
);

test("successful cache hit does not call Supabase or write request logs", () =>
  withWorkerGlobals(async (cache) => {
    let fetches = 0;
    let logs = 0;
    await cache.put(request(), Response.json([{ id: "cached" }], { headers: { "cache-control": "public, s-maxage=21600" } }));
    globalThis.fetch = (async () => { fetches++; return Response.json([]); }) as typeof fetch;
    console.log = () => { logs++; };

    const response = await handler.fetch(request(), env);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ id: "cached" }]);
    assert.equal(fetches, 0);
    assert.equal(logs, 0);
  })
);

test("upstream failures retain a throttled error log without exposing query data", () =>
  withWorkerGlobals(async () => {
    const errors: string[] = [];
    globalThis.fetch = (async () => { throw new TypeError("network unavailable"); }) as typeof fetch;
    console.error = (message?: unknown) => { errors.push(String(message)); };

    const first = await handler.fetch(request(), env);
    const second = await handler.fetch(request(), env);
    assert.equal(first.status, 502);
    assert.equal(second.status, 502);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /supabase_proxy_error/);
    assert.match(errors[0], /heroes/);
    assert.doesNotMatch(errors[0], /select%3Did|anon-key|project\.supabase/);
  })
);
