import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const src = () => read("src/components/SupporterBadge.tsx");

test("SupporterBadge: small image is inlined (no request) and both sizes use the agreed heights", () => {
  const s = src();
  assert.match(s, /from "@\/assets\/supporter-badge-48\.webp\?inline"/);
  assert.match(s, /h-4 w-auto/); // sm, same height as VerifiedBadge
  assert.match(s, /h-5 w-auto/); // lg, profile header
  assert.match(s, /shrink-0/);
});

test("SupporterBadge: interactive badge is a 44px-target button that opens a Popover saying ผู้สนับสนุน", () => {
  const s = src();
  assert.match(s, /<Popover/);
  assert.match(s, /type="button"/);
  assert.match(s, /aria-label=\{t\("ผู้สนับสนุน"\)\}/);
  // 44x44 target that reaches only 4px to the left (the row gap), so it never covers the name link before it
  assert.match(s, /before:-inset-y-\[14px\] before:-left-1 before:-right-\[14px\]/);
  assert.doesNotMatch(s, /before:-inset-\[14px\]/);
  assert.match(s, />\{t\("ผู้สนับสนุน"\)\}</);
  assert.match(s, /src=\{SUPPORTER_BADGE_URL\}/);
  assert.match(s, /width=\{\d+\}/);
  assert.match(s, /height=\{\d+\}/);
});

test("SupporterBadge: non-interactive variant is a static image for rows that are links", () => {
  const s = src();
  assert.match(s, /role="img"/);
  assert.match(s, /title=\{t\("ผู้สนับสนุน"\)\}/);
  assert.match(s, /interactive = true/);
});

test("SupporterBadge: no raw colours, large image comes from R2", () => {
  assert.doesNotMatch(src(), /#[0-9a-fA-F]{3,8}\b/);
  assert.match(read("src/lib/siteConfig.ts"), /export const SUPPORTER_BADGE_URL = `\$\{ASSETS_BASE\}\/v1\/supporter-badge-192\.webp`;/);
});

test("badge images exist and stay small", () => {
  assert.ok(statSync(new URL("src/assets/supporter-badge-48.webp", root)).size < 6 * 1024);
  assert.ok(statSync(new URL("public/v1/supporter-badge-192.webp", root)).size < 40 * 1024);
});
