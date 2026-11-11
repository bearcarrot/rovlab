import { test } from "node:test";
import assert from "node:assert/strict";

const workerUrl = new URL("../../cloudflare/announcements-cache/worker.js", import.meta.url);

function setupCache() {
  const entries = new Map<string, Response>();
  const cache = {
    async match(key: Request) {
      const hit = entries.get(key.url);
      return hit?.clone();
    },
    async put(key: Request, response: Response) {
      entries.set(key.url, response.clone());
    },
  };
  (globalThis as unknown as { caches: { default: typeof cache } }).caches = { default: cache };
  return entries;
}

async function loadWorker() {
  const module = await import(workerUrl.href);
  return module.default as { fetch(request: Request, env: Record<string, string>): Promise<Response> };
}

const env = { SUPABASE_URL: "https://project.supabase.co/", SUPABASE_ANON_KEY: "anon-key" };

test("Cloudflare Worker fetches only public rows and caches the combined snapshot", async () => {
  const entries = setupCache();
  const realFetch = globalThis.fetch;
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    if (String(input).includes("/rpc/get_announcement_schedule")) {
      return Response.json([{ server_now: "2026-11-11T10:00:00.000Z", next_change: "2026-11-11T10:10:00.000Z" }]);
    }
    return Response.json([{ id: "public-1", status: "published" }]);
  }) as typeof fetch;

  try {
    const worker = await loadWorker();
    const request = new Request("https://rovlab.app/api/announcements-cache");
    const first = await worker.fetch(request, env);
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("x-rovlab-cache"), "MISS");
    assert.match(first.headers.get("cache-control") ?? "", /max-age=60/);
    assert.deepEqual(await first.json(), {
      items: [{ id: "public-1", status: "published" }],
      schedule: { serverNow: "2026-11-11T10:00:00.000Z", nextChange: "2026-11-11T10:10:00.000Z" },
    });
    assert.equal(calls.length, 2);
    assert.equal(calls.every((call) => (call.init?.headers as Record<string, string>).apikey === "anon-key"), true);
    assert.equal(calls.some((call) => JSON.stringify(call.init?.headers).toLowerCase().includes("service_role")), false);
    assert.equal(entries.size, 1);

    const second = await worker.fetch(request, env);
    assert.equal(second.headers.get("x-rovlab-cache"), "HIT");
    assert.equal(calls.length, 2, "cache hit must not call Supabase again");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Worker does not cache across an imminent announcement boundary", async () => {
  const entries = setupCache();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request) => {
    if (String(input).includes("/rpc/get_announcement_schedule")) {
      return Response.json([{ server_now: new Date().toISOString(), next_change: new Date(Date.now() + 500).toISOString() }]);
    }
    return Response.json([]);
  }) as typeof fetch;

  try {
    const worker = await loadWorker();
    const response = await worker.fetch(new Request("https://rovlab.app/api/announcements-cache"), env);
    assert.equal(response.status, 200);
    assert.equal(entries.size, 0);
    assert.match(response.headers.get("cache-control") ?? "", /max-age=0/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("Worker rejects unsupported methods and never caches upstream errors", async () => {
  const entries = setupCache();
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("upstream error", { status: 500 })) as typeof fetch;
  try {
    const worker = await loadWorker();
    assert.equal((await worker.fetch(new Request("https://rovlab.app/api/announcements-cache", { method: "POST" }), env)).status, 405);
    const failed = await worker.fetch(new Request("https://rovlab.app/api/announcements-cache"), env);
    assert.equal(failed.status, 502);
    assert.equal(failed.headers.get("cache-control"), "no-store");
    assert.equal(entries.size, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});
