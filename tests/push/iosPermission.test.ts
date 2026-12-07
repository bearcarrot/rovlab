import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pushSupport, type PushEnv } from "../../src/features/push/support.ts";

// Run: node --experimental-strip-types --test tests/push/iosPermission.test.ts
// #542 iOS Web Push permission UX. The guidance has to differ by platform and display mode, and the permission prompt has
// to stay inside the user's tap. The on-device checks (iOS Home Screen app and normal browser, Allow / Denied / Default) are
// manual: this file covers the logic and the code paths that decide them.

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const withoutComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const env: PushEnv = { hasServiceWorker: true, hasPushManager: true, hasNotification: true, permission: "default", ua: ANDROID, maxTouchPoints: 5, standalone: false };

test("iOS Home Screen app: Default and Allow are ready, Denied is its own state", () => {
  for (const ua of [IPHONE, IPAD]) {
    const ios = { ...env, ua, standalone: true };
    assert.equal(pushSupport({ ...ios, permission: "default" }), "ready", `${ua} default`);
    assert.equal(pushSupport({ ...ios, permission: "granted" }), "ready", `${ua} allow`);
    assert.equal(pushSupport({ ...ios, permission: "denied" }), "denied-ios", `${ua} denied`);
  }
});

test("every other denied case keeps the browser site-settings guidance", () => {
  assert.equal(pushSupport({ ...env, permission: "denied" }), "denied", "Android / desktop browser");
  assert.equal(pushSupport({ ...env, ua: IPHONE, standalone: false, permission: "denied" }), "denied", "iOS in a browser with the APIs present");
});

test("not installed, not supported and denied are different states", () => {
  const notInstalled = pushSupport({ ...env, ua: IPHONE, hasPushManager: false, hasNotification: false });
  const unsupported = pushSupport({ ...env, hasServiceWorker: false });
  const denied = pushSupport({ ...env, ua: IPHONE, standalone: true, permission: "denied" });
  assert.deepEqual([notInstalled, unsupported, denied], ["ios-install", "unsupported", "denied-ios"]);
  assert.equal(new Set([notInstalled, unsupported, denied, "denied"]).size, 4);
});

test("Settings gives each state its own message; iOS Home Screen denied names iOS Settings, not the browser", () => {
  const src = read("src/pages/Settings.tsx");
  const note = src.slice(src.indexOf("function pushNote"), src.indexOf("// Web Push (docs/WEB_PUSH.md)"));
  const text = (kind: string) => {
    const m = new RegExp(`case "${kind}":\\s+return t\\("([^"]+)"\\);`).exec(note);
    assert.ok(m, `case ${kind}`);
    return m[1];
  };
  const messages = ["ios-install", "in-app", "denied-ios", "denied", "unsupported"].map(text);
  assert.equal(new Set(messages).size, messages.length, "no two states share a message");
  const ios = text("denied-ios");
  assert.match(ios, /การตั้งค่า iOS › การแจ้งเตือน › RoV LAB/);
  assert.match(ios, /เพิ่มลงหน้าจอโฮม/, "tells how to reinstall when the app is not listed in iOS Notifications");
  assert.doesNotMatch(ios, /การตั้งค่าเว็บไซต์ของเบราว์เซอร์/, "no browser site settings advice on iOS");
  assert.match(text("denied"), /การตั้งค่าเว็บไซต์ของเบราว์เซอร์/);
  const pack = read("src/i18n/en/misc.ts");
  assert.ok(pack.includes(`"${ios}":`), "English version exists");
  assert.match(src, /const canToggle = push\.support === "ready" \|\| push\.enabled;/, "a denied state cannot be toggled on");
});

test("the permission prompt is the first async step of the tap", () => {
  // enablePush: only the sync config guard may run before Notification.requestPermission()
  const push = withoutComments(read("src/features/push/push.ts"));
  const enable = push.slice(push.indexOf("export async function enablePush"), push.indexOf("export async function disablePush"));
  const prompt = "await Notification.requestPermission()";
  assert.ok(enable.includes(prompt));
  assert.equal(enable.indexOf("await "), enable.indexOf(prompt), "first await is the permission prompt");
  assert.doesNotMatch(enable.slice(0, enable.indexOf(prompt)), /\bawait\b|\.then\(|setTimeout|queueMicrotask/);
  // usePushDevice.toggle: nothing awaited between the tap and enablePush
  const hook = withoutComments(read("src/features/push/usePushDevice.ts"));
  const toggle = hook.slice(hook.indexOf("const toggle = useCallback"), hook.indexOf("const savePrefs"));
  assert.equal(toggle.indexOf("await "), toggle.indexOf("await enablePush(userId)"), "first await is enablePush");
  // Settings: the switch calls push.toggle directly
  const settings = withoutComments(read("src/pages/Settings.tsx"));
  const onToggle = settings.slice(settings.indexOf("const onToggle"), settings.indexOf("const onPref"));
  assert.equal(onToggle.indexOf("await "), onToggle.indexOf("await push.toggle(on)"), "first await is push.toggle");
  // nothing else asks for permission
  const calls = (file: string) => (withoutComments(read(file)).match(/requestPermission\(/g) ?? []).length;
  assert.equal(calls("src/features/push/push.ts"), 1);
  assert.equal(calls("src/features/push/usePushDevice.ts"), 0);
  assert.equal(calls("src/pages/Settings.tsx"), 0);
});
