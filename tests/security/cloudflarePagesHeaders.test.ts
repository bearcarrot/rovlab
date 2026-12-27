import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
const middleware = readFileSync(new URL("../../functions/_middleware.ts", import.meta.url), "utf8");
const redirects = readFileSync(new URL("../../public/_redirects", import.meta.url), "utf8");
const wrangler = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8");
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
  assert.match(headers, /^\/heroes\/\*\n  Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=600$/m);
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
    "/api/discord/link/complete",
    "/api/share-image",
    "/api/public-visitors",
    "/api/public-stats",
    "/api/public-sponsors",
    "/draft/*",
    "/tier-list/*",
  ]) {
    assert.ok(routes.include.includes(path), path);
  }
  assert.ok(!routes.include.includes("/api/*"), "core /api/sb reads must bypass Pages Functions");
  assert.ok(!routes.include.includes("/heroes/*"), "hero pages must be served as static prerendered assets");
  assert.ok(!routes.include.includes("/sb-rest/*"), "PostgREST requests must bypass Pages Functions and use client fallback");
  assert.deepEqual(routes.exclude, []);
  assert.ok(!routes.include.includes("/*"), "static assets must not invoke a catch-all Function");
});

test("Cloudflare Pages preserves the temporary AI catalog redirect", () => {
  assert.match(redirects, /^\/ai-catalog\.json \/\.well-known\/ai-catalog\.json 302$/m);
});

test("Pages preview cannot write to the production R2 bucket", () => {
  const preview = wrangler.split("[env.preview.vars]")[1] ?? "";
  assert.match(wrangler, /^R2_BUCKET_NAME = "rovlab-assets"$/m);
  assert.match(wrangler, /^R2_ACCOUNT_ID = "[a-f0-9]{32}"$/m);
  assert.match(preview, /^R2_ACCOUNT_ID = ""$/m);
  assert.match(preview, /^R2_BUCKET_NAME = ""$/m);
  assert.match(preview, /^R2_PUBLIC_BASE_URL = "https:\/\/preview-assets\.rovlab\.app"$/m);
  assert.match(wrangler, /^\[\[env\.preview\.r2_buckets\]\]$/m);
  assert.match(preview + wrangler.split("[[env.preview.r2_buckets]]")[1], /bucket_name = "rovlab-assets-preview"/);
  assert.match(wrangler, /^VERCEL_FALLBACK_ORIGIN = "https:\/\/rovlab-origin\.vercel\.app"$/m);
});
