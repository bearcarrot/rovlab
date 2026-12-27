import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
const middleware = readFileSync(new URL("../../functions/_middleware.ts", import.meta.url), "utf8");
const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const globalHeaders = vercel.headers.find((rule) => rule.source === "/(.*)")?.headers ?? [];
const vercelCsp = globalHeaders.find((header) => header.key.toLowerCase() === "content-security-policy")?.value;

test("Cloudflare Pages preserves the production security header policy", () => {
  for (const [name, value] of [
    ["X-Content-Type-Options", "nosniff"],
    ["X-Frame-Options", "DENY"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
    ["Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()"],
    ["Strict-Transport-Security", "max-age=31536000"],
  ]) {
    assert.ok(headers.includes(`  ${name}: ${value}\n`), name);
  }
  assert.ok(vercelCsp, "Vercel CSP must exist as the parity source");
  assert.ok(headers.includes(`  Content-Security-Policy: ${vercelCsp}`), "Pages static CSP must exactly match Vercel");
  assert.ok(middleware.includes(`const CSP = "${vercelCsp}"`), "Pages Function CSP must exactly match Vercel");
});

test("Cloudflare Pages preserves immutable asset and no-store HTML cache policies", () => {
  assert.match(headers, /^\/assets\/\*\n  Cache-Control: public, max-age=31536000, immutable$/m);
  assert.match(headers, /^\/v1\/\*\n  Cache-Control: public, max-age=31536000, immutable$/m);
  assert.match(headers, /^\/index\.html\n  Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0$/m);
  for (const extension of ["png", "webp", "svg", "ico", "jpg", "jpeg", "gif"]) {
    assert.match(headers, new RegExp(`^/\\*\\.${extension}\\n  Cache-Control: public, max-age=86400, stale-while-revalidate=604800$`, "m"));
  }
});

const routes = JSON.parse(readFileSync(new URL("../../public/_routes.json", import.meta.url), "utf8")) as {
  version: number;
  include: string[];
  exclude: string[];
};

test("Cloudflare Pages Functions are limited to server-rendered and write API routes", () => {
  assert.equal(routes.version, 1);
  for (const path of [
    "/api/upload",
    "/api/guide-upload",
    "/api/publish-data",
    "/api/share-image",
    "/api/discord/link/complete",
    "/draft/*",
    "/tier-list/*",
    "/heroes/*",
  ]) assert.ok(routes.include.includes(path), path);
  assert.deepEqual(routes.exclude, []);
  assert.ok(!routes.include.includes("/*"), "static assets must not invoke a Function");
  assert.ok(!routes.include.includes("/api/*"), "existing request-proxy Worker routes must not be shadowed");
});
