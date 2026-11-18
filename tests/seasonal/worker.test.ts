import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../../workers/seasonal-events/index.js";

function createEnv({ changes = 1, items = [], ambientItems = [], blockedWord = null, recentSubmission = false }: { changes?: number; items?: unknown[]; ambientItems?: unknown[]; blockedWord?: string | null; recentSubmission?: boolean } = {}) {
  const calls: string[] = [];
  const bindings: unknown[][] = [];
  let allCalls = 0;
  const DB = {
    prepare(sql: string) {
      calls.push(sql);
      return {
        bind(...params: unknown[]) {
          bindings.push(params);
          return this;
        },
        async first() {
          if (/FROM blocked_words/i.test(sql)) return blockedWord ? { word: blockedWord } : null;
          if (/FROM krathongs/i.test(sql) && /ip_hash/i.test(sql)) return recentSubmission ? { limited: 1 } : null;
          return { ok: 1 };
        },
        async all() {
          const results = allCalls++ === 0 ? items : ambientItems;
          return { results };
        },
        async run() {
          return { meta: { changes } };
        },
      };
    },
  };
  return { env: { DB, RATE_LIMIT_SALT: "test-only-secret" }, calls, bindings };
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
  const { env, calls } = createEnv({ items: [], ambientItems: items });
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

test("prayer containing a D1 blocklist term is rejected before insert", async () => {
  const { env, calls, bindings } = createEnv({ blockedWord: "ควย" });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.13",
    },
    body: JSON.stringify({ kind: "lotus", prayer: "ขอให้ ค-ว-ย โชคดี" }),
  }), env);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, "PROFANITY_DETECTED");
  assert.ok(bindings.some((params) => params.includes("ขอให้ควยโชคดี")));
  assert.equal(calls.some((sql) => /INSERT INTO krathongs/i.test(sql)), false);
});

test("clean prayer passes the D1 blocklist lookup", async () => {
  const { env } = createEnv({ blockedWord: null });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.14",
    },
    body: JSON.stringify({ kind: "lotus", prayer: "ขอให้มีความสุขและสุขภาพแข็งแรง" }),
  }), env);
  assert.equal(response.status, 201);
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


test("oversized streamed request is rejected even without Content-Length", async () => {
  const { env, calls } = createEnv();
  const body = JSON.stringify({ kind: "lotus", prayer: "ก".repeat(1100) });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.20",
    },
    body,
  }), env);
  assert.equal(response.status, 413);
  assert.equal(calls.length, 0);
});

test("rate limit is checked before blocklist lookup", async () => {
  const { env, calls } = createEnv({ recentSubmission: true });
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.21",
    },
    body: JSON.stringify({ kind: "lotus", prayer: "ข้อความทดสอบ" }),
  }), env);
  assert.equal(response.status, 429);
  assert.equal(calls.some((sql) => /FROM blocked_words/i.test(sql)), false);
});

test("non-object JSON payload is rejected", async () => {
  const { env, calls } = createEnv();
  const response = await worker.fetch(new Request("https://example.workers.dev/v1/krathongs", {
    method: "POST",
    headers: {
      Origin: "https://rovlab.app",
      "Content-Type": "application/json",
      "CF-Connecting-IP": "192.0.2.22",
    },
    body: JSON.stringify(["lotus", "test"]),
  }), env);
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});
