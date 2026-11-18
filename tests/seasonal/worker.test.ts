import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../workers/seasonal-events/index.js";

function createEnv({ changes = 1, items = [] } = {}) {
  const calls: string[] = [];
  const DB = {
    prepare(sql: string) {
      calls.push(sql);
      return {
        bind() {
          return this;
        },
        async first() {
          return { ok: 1 };
        },
        async all() {
          return { results: items };
        },
        async run() {
          return { meta: { changes } };
        },
      };
    },
  };
  return { env: { DB, RATE_LIMIT_SALT: "test-only-secret" }, calls };
}

test("health endpoint confirms the isolated D1 binding", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(new Request("https://example.workers.dev/health"), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, service: "rovlab-seasonal-events" });
});

test("community feed returns recent items with the allowed RoV LAB CORS origin", async () => {
  const items = [{ id: "one", kind: "lotus", prayer: "ขอให้โชคดี", createdAt: new Date().toISOString() }];
  const { env } = createEnv({ items });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    headers: { Origin: "https://rovlab.app" },
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://rovlab.app");
  assert.deepEqual(await response.json(), { items, ambient: false });
});

test("quiet-period feed falls back to a random prayer from retained community data", async () => {
  const items = [{ id: "older", kind: "lotus", prayer: "ขอให้โชคดี", createdAt: "2026-11-18T00:00:00.000Z" }];
  const { env, calls } = createEnv({ items: [] });
  let queryCount = 0;
  env.DB.prepare = (sql: string) => {
    calls.push(sql);
    queryCount += 1;
    return {
      bind() { return this; },
      async all() { return { results: queryCount === 1 ? [] : items }; },
    };
  };
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    headers: { Origin: "https://rovlab.app" },
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { items, ambient: true });
  assert.match(calls[1], /ORDER BY RANDOM\(\)/);
});

test("valid prayer submission is accepted", async () => {
  const { env, calls } = createEnv({ changes: 1 });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.10",
    },
    body: JSON.stringify({ kind: "banana-leaf", prayer: "ขอให้มีความสุข" }),
  }), env);
  assert.equal(response.status, 201);
  const payload = await response.json() as { item: { id: string; kind: string; prayer: string } };
  assert.ok(payload.item.id);
  assert.equal(payload.item.kind, "banana-leaf");
  assert.equal(payload.item.prayer, "ขอให้มีความสุข");
  assert.match(calls.join(" "), /INSERT INTO krathongs/);
});

test("rate-limited prayer submission returns 429", async () => {
  const { env } = createEnv({ changes: 0 });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.11",
    },
    body: JSON.stringify({ kind: "lotus", prayer: "ทดสอบ" }),
  }), env);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "8");
});

test("submission rejects unapproved origins", async () => {
  const { env } = createEnv();
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://attacker.example",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.12",
    },
    body: JSON.stringify({ kind: "lotus", prayer: "ทดสอบ" }),
  }), env);
  assert.equal(response.status, 403);
});
