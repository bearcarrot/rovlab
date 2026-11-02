import { test } from "node:test";
import assert from "node:assert/strict";
import { detectInstallEnv } from "../../src/features/pwa/platform.ts";

// Run: node --experimental-strip-types --test tests/pwa/platform.test.ts  (Node >= 22.6)
const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPHONE_LINE = `${IPHONE_SAFARI} Line/14.5.0`;
const IPHONE_FB =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 [FBAN/FBIOS;FBAV/450.0.0.38.108;FBDV/iPhone14,2]";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36";
const ANDROID_FB = `${ANDROID_CHROME} [FB_IAB/FB4A;FBAV/450.0.0.38.108;]`;
const ANDROID_LINE = `${ANDROID_CHROME} Line/14.5.0`;
const IPADOS_DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

test("P1 iPhone Safari is iOS, not in-app", () => {
  assert.deepEqual(detectInstallEnv(IPHONE_SAFARI, 5), { ios: true, inApp: null });
});
test("P2 iOS LINE in-app browser", () => {
  assert.deepEqual(detectInstallEnv(IPHONE_LINE, 5), { ios: true, inApp: "line" });
});
test("P3 iOS Facebook in-app browser", () => {
  assert.deepEqual(detectInstallEnv(IPHONE_FB, 5), { ios: true, inApp: "facebook" });
});
test("P4 Android Chrome is neither iOS nor in-app", () => {
  assert.deepEqual(detectInstallEnv(ANDROID_CHROME, 5), { ios: false, inApp: null });
});
test("P5 Android Facebook / LINE in-app browsers", () => {
  assert.deepEqual(detectInstallEnv(ANDROID_FB, 5), { ios: false, inApp: "facebook" });
  assert.deepEqual(detectInstallEnv(ANDROID_LINE, 5), { ios: false, inApp: "line" });
});
test("P6 iPadOS (Macintosh UA + touch) is iOS; a real Mac is not", () => {
  assert.equal(detectInstallEnv(IPADOS_DESKTOP_UA, 5).ios, true);
  assert.equal(detectInstallEnv(IPADOS_DESKTOP_UA, 0).ios, false);
});
