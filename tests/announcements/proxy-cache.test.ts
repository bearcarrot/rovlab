import { test } from "node:test";
import assert from "node:assert/strict";
import handler from "../../api/sb.ts";

const processEnv = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

async function withEnv<T>(fn: () => Promise<T>): Promise<T> {
  const saved = { url: processEnv.VITE_SUPABASE_URL, key: processEnv.VITE_SUPABASE_ANON_KEY };
  const realFetch = globalThis.fetch;
  processEnv.VITE_SUPABASE_URL = "https://project.supabase.co";
  processEnv.VITE_SUPABASE_ANON_KEY = "anon-key";
  try {
    return await fn();
  } finally {
    globalThis.fetch = realFetch;
    processEnv.VITE_SUPABASE_URL = saved.url;
    processEnv.VITE_SUPABASE_ANON_KEY = saved.key;
  }
}

test("announcement snapshot combines public rows, schedule and the maintenance row with a bounded shared-cache TTL", () =>
  withEnv(async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const serverNow = new Date().toISOString();
    const nextChange = new Date(Date.now() + 10 * 60_000).toISOString();
    const maintenance = { enabled: false, starts_at: null, ends_at: null, message: "", eta_note: "", server_now: serverNow };
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), headers: init?.headers as Record<string, string> });
      if (String(input).includes("/rpc/get_announcement_schedule")) {
        return Response.json([{ server_now: serverNow, next_change: nextChange }]);
      }
      if (String(input).includes("/rpc/get_maintenance")) return Response.json([maintenance]);
      return Response.json([{ id: "public-1", status: "published" }]);
    }) as typeof fetch;

    const response = await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control") ?? "", /s-maxage=60/);
    assert.match(response.headers.get("cache-control") ?? "", /stale-while-revalidate=0/);
    assert.deepEqual(await response.json(), {
      items: [{ id: "public-1", status: "published" }],
      schedule: { serverNow, nextChange },
      maintenance,
    });
    assert.equal(calls.length, 3);
    assert.equal(calls.every((call) => call.headers.apikey === "anon-key"), true);
    assert.equal(calls.some((call) => JSON.stringify(call.headers).includes("service_role")), false);
  }));

test("announcement snapshot shortens cache lifetime before the next schedule boundary", () =>
  withEnv(async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).includes("/rpc/get_announcement_schedule")) {
        return Response.json([{ server_now: new Date().toISOString(), next_change: new Date(Date.now() + 20_000).toISOString() }]);
      }
      return Response.json([]);
    }) as typeof fetch;

    const response = await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"));
    assert.equal(response.status, 200);
    const ttl = Number((response.headers.get("cache-control") ?? "").match(/s-maxage=(\d+)/)?.[1]);
    assert.ok(ttl >= 1 && ttl < 20, `expected boundary-aware TTL below 20s, got ${ttl}`);
  }));

test("announcement snapshot never caches imminent boundaries or upstream errors", () =>
  withEnv(async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).includes("/rpc/get_announcement_schedule")) {
        return Response.json([{ server_now: new Date().toISOString(), next_change: new Date(Date.now() + 300).toISOString() }]);
      }
      return Response.json([]);
    }) as typeof fetch;
    const imminent = await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"));
    assert.equal(imminent.status, 200);
    assert.equal(imminent.headers.get("cache-control"), "no-store");

    globalThis.fetch = (async () => new Response("upstream error", { status: 500 })) as typeof fetch;
    const failed = await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"));
    assert.equal(failed.status, 502);
    assert.equal(failed.headers.get("cache-control"), "no-store");
  }));

test("announcement snapshot rejects methods and unexpected query parameters", () =>
  withEnv(async () => {
    assert.equal((await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot", { method: "POST" }))).status, 405);
    assert.equal((await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot&q=select%3Did"))).status, 400);
  }));

test("maintenance snapshot (Vercel fallback): one rpc call, known columns only, TTL ≤ 60 s and cut before the window starts", () =>
  withEnv(async () => {
    const calls: { url: string; method?: string }[] = [];
    const startsAt = new Date(Date.now() + 20_000).toISOString();
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method });
      return Response.json([{
        enabled: true, starts_at: startsAt, ends_at: new Date(Date.now() + 3_600_000).toISOString(),
        message: "ปิดปรับปรุง", eta_note: "", server_now: new Date().toISOString(), extra: "x",
      }]);
    }) as typeof fetch;

    const response = await handler(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"));
    assert.equal(response.status, 200);
    const ttl = Number((response.headers.get("cache-control") ?? "").match(/s-maxage=(\d+)/)?.[1]);
    assert.ok(ttl >= 1 && ttl < 20, `expected a TTL below 20 s, got ${ttl}`);
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), ["enabled", "ends_at", "eta_note", "message", "server_now", "starts_at"]);
    assert.deepEqual(calls, [{ url: "https://project.supabase.co/rest/v1/rpc/get_maintenance", method: "POST" }]);
  }));

test("maintenance snapshot (Vercel fallback): a malformed row is a 502 that is not cached", () =>
  withEnv(async () => {
    globalThis.fetch = (async () => Response.json([{ enabled: "yes" }])) as typeof fetch;
    const response = await handler(new Request("https://rovlab.app/api/sb?t=maintenance_snapshot"));
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }));

test("announcement snapshot (Vercel fallback): a failed maintenance read still serves announcements with maintenance null", () =>
  withEnv(async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (String(input).includes("/rpc/get_announcement_schedule")) {
        return Response.json([{ server_now: new Date().toISOString(), next_change: null }]);
      }
      if (String(input).includes("/rpc/get_maintenance")) return new Response("boom", { status: 500 });
      return Response.json([]);
    }) as typeof fetch;
    const response = await handler(new Request("https://rovlab.app/api/sb?t=announcement_snapshot"));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).maintenance, null);
  }));
