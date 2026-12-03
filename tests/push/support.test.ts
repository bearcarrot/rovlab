import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { base64UrlToBytes, pushSupport, sameKey, type PushEnv } from "../../src/features/push/support.ts";

// Run: node --experimental-strip-types --test tests/push/support.test.ts

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const LINE = IPHONE + " Line/14.5.0";
const full: PushEnv = { hasServiceWorker: true, hasPushManager: true, hasNotification: true, permission: "default", ua: ANDROID, maxTouchPoints: 5, standalone: false };

test("what the Settings row tells each browser", () => {
  assert.equal(pushSupport(full), "ready");
  assert.equal(pushSupport({ ...full, permission: "granted" }), "ready");
  assert.equal(pushSupport({ ...full, permission: "denied" }), "denied");
  // iPhone Safari tab: no PushManager until the site is added to the Home Screen
  assert.equal(pushSupport({ ...full, ua: IPHONE, hasPushManager: false, hasNotification: false }), "ios-install");
  assert.equal(pushSupport({ ...full, ua: IPHONE, standalone: true }), "ready");
  assert.equal(pushSupport({ ...full, ua: IPHONE, standalone: true, hasPushManager: false }), "unsupported", "installed on iOS < 16.4");
  assert.equal(pushSupport({ ...full, ua: LINE }), "in-app");
  assert.equal(pushSupport({ ...full, hasServiceWorker: false }), "unsupported");
});

test("a subscription made with an old VAPID key is detected", () => {
  const key = base64UrlToBytes("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  assert.equal(key.length, 65);
  assert.equal(sameKey(key.slice().buffer, key), true);
  const other = key.slice();
  other[64] ^= 1;
  assert.equal(sameKey(other.buffer, key), false);
  assert.equal(sameKey(null, key), false);
});

test("members without push never download the push module", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const file of ["src/features/auth/AuthContext.tsx", "src/features/notifications/NotificationsContext.tsx"]) {
    const src = read(file);
    assert.doesNotMatch(src, /from "@\/features\/push\/push"/, `${file}: static import would put it in the main bundle`);
    assert.match(src, /if \(hasPushDevice\(\)\)[^\n]*\n?[^\n]*import\("@\/features\/push\/push"\)/, file);
  }
});
