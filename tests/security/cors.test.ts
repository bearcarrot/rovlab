import assert from "node:assert/strict";
import test from "node:test";
import { buildCorsHeaders, withCors } from "../../supabase/functions/_shared/cors.ts";

test("CORS echoes an explicitly allowed production origin", () => {
  const headers = buildCorsHeaders("https://rovlab.app", ["POST"]);
  assert.equal(headers["Access-Control-Allow-Origin"], "https://rovlab.app");
  assert.equal(headers["Access-Control-Allow-Methods"], "POST, OPTIONS");
  assert.equal(headers.Vary, "Origin");
});

test("CORS does not grant browser access to an unknown origin", () => {
  const headers = buildCorsHeaders("https://attacker.example", ["POST"]);
  assert.equal(headers["Access-Control-Allow-Origin"], undefined);
});

test("CORS supports explicit per-environment preview origins", () => {
  const headers = buildCorsHeaders("https://preview.rovlab.app", ["GET"], ["https://preview.rovlab.app"]);
  assert.equal(headers["Access-Control-Allow-Origin"], "https://preview.rovlab.app");
  assert.equal(headers["Access-Control-Allow-Methods"], "GET, OPTIONS");
});

test("CORS rejects malformed and non-origin allowlist entries", () => {
  const headers = buildCorsHeaders("https://evil.example", ["POST"], ["https://good.example/path", "not-an-origin"]);
  assert.equal(headers["Access-Control-Allow-Origin"], undefined);
});

test("CORS wrapper handles preflight without invoking the endpoint", async () => {
  let called = false;
  const handler = withCors(() => {
    called = true;
    return new Response("unexpected");
  }, ["POST"]);
  const response = await handler(new Request("https://edge.example", {
    method: "OPTIONS",
    headers: { origin: "https://rovlab.app", "access-control-request-method": "POST" },
  }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://rovlab.app");
  assert.equal(called, false);
});

test("CORS wrapper rejects methods outside the endpoint allowlist", async () => {
  const handler = withCors(() => new Response("ok"), ["POST"]);
  const response = await handler(new Request("https://edge.example", {
    method: "GET",
    headers: { origin: "https://rovlab.app" },
  }));
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://rovlab.app");
});

test("CORS wrapper replaces wildcard response headers with the allowed origin", async () => {
  const handler = withCors(() => new Response("ok", {
    headers: { "Access-Control-Allow-Origin": "*", "Content-Type": "text/plain" },
  }), ["POST"]);
  const response = await handler(new Request("https://edge.example", {
    method: "POST",
    headers: { origin: "https://rovlab.app" },
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://rovlab.app");
});
