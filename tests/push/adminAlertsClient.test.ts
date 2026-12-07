import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// #542 client wiring (source-level, same approach as the other tests/push and tests/ui files).

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");

test("push client: adminAlerts only comes back for admins, and the setter calls the admin-only RPC", () => {
  const src = read("src/features/push/push.ts");
  assert.match(src, /adminAlerts\?: boolean/);
  assert.match(src, /typeof d\.adminAlerts === "boolean" \? \{ adminAlerts: d\.adminAlerts \} : \{\}/, "absent for non-admins, not defaulted");
  assert.match(src, /supabase\.rpc\("set_admin_push_alerts", \{ p_enabled: enabled \}\)/);
  assert.match(src, /supabase\.rpc\("set_push_preferences", \{ p_replies: replies, p_announcements: announcements \}\)/, "member preferences RPC unchanged");
});

test("usePushDevice: saveAdminAlerts does nothing without adminAlerts and rolls back on failure", () => {
  const src = read("src/features/push/usePushDevice.ts");
  assert.match(src, /if \(!prefs \|\| prefs\.adminAlerts === undefined\) return;/);
  assert.match(src, /await setAdminPushAlerts\(next\);[\s\S]*?setPrefs\(previous\);/);
});

test("Settings: the Admin Alerts row is rendered only when the server sent adminAlerts", () => {
  const src = read("src/pages/Settings.tsx");
  assert.match(src, /push\.prefs\.adminAlerts !== undefined && \(/);
  assert.ok(src.includes('t("แจ้งเตือนงานแอดมิน")'));
  assert.match(src, /enabled=\{push\.prefs\.adminAlerts\}/);
});

test("AdminHub: ?tab= opens only the three queue tabs, only for admins, then clears the param", () => {
  const src = read("src/pages/AdminHub.tsx");
  assert.match(src, /const PUSH_TABS: Record<string, Mode> = \{ reports: "reports", rank: "rank", contact: "contact" \};/);
  assert.match(src, /if \(!target \|\| !isAdmin\) return;/);
  assert.match(src, /next\.delete\("tab"\);/);
  assert.match(src, /if \(!isAdmin\) return <Admin group="rest" \/>;/, "non-admins still get the no-permission view");
});

test("English pack has the Admin Alerts strings (and the keys exist in Settings)", () => {
  const pack = read("src/i18n/en/misc.ts");
  assert.ok(pack.includes('"แจ้งเตือนงานแอดมิน": "Admin review alerts"'));
  const settings = read("src/pages/Settings.tsx");
  assert.ok(settings.includes("เมื่อมีรายงานคอมเมนต์หรือ Community คำขอ Verified Rank หรือข้อความติดต่อใหม่"));
  assert.ok(pack.includes("เมื่อมีรายงานคอมเมนต์หรือ Community คำขอ Verified Rank หรือข้อความติดต่อใหม่"));
});
