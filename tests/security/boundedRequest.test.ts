import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBounded } from "../../supabase/functions/_shared/request.ts";

test("readJsonBounded parses a valid body within the byte budget", async () => {
  const req = new Request("https://example.test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug: "nakroth" }),
  });
  const result = await readJsonBounded(req, 128);
  assert.deepEqual(result, { ok: true, value: { slug: "nakroth" } });
});

test("readJsonBounded rejects an oversized declared body before reading", async () => {
  const req = new Request("https://example.test", {
    method: "POST",
    headers: { "content-length": "129" },
    body: "{}",
  });
  assert.deepEqual(await readJsonBounded(req, 128), { ok: false, reason: "too_large" });
});

test("readJsonBounded enforces the limit on chunked bodies without Content-Length", async () => {
  const chunks = [new TextEncoder().encode('{"data":"'), new Uint8Array(256).fill(97), new TextEncoder().encode('"}')];
  const body = new ReadableStream<Uint8Array>({
    start(controller) { for (const chunk of chunks) controller.enqueue(chunk); controller.close(); },
  });
  const req = new Request("https://example.test", { method: "POST", body, duplex: "half" } as RequestInit);
  assert.deepEqual(await readJsonBounded(req, 128), { ok: false, reason: "too_large" });
});

test("readJsonBounded rejects malformed UTF-8 and JSON", async () => {
  const req = new Request("https://example.test", { method: "POST", body: "{invalid" });
  assert.deepEqual(await readJsonBounded(req, 128), { ok: false, reason: "invalid_json" });
});
