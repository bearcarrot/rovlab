import assert from "node:assert/strict";
import test from "node:test";
import { buildCorsHeaders } from "../../supabase/functions/_shared/cors.ts";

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
