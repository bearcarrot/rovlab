import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  isAnnouncementPopupBusy,
  setAnnouncementPopupBusy,
  subscribeAnnouncementPopupBusy,
} from "../../src/features/announcements/popupGate.ts";

// Run: node --experimental-strip-types --test tests/ui/whatsNew.test.ts

const root = new URL("../../", import.meta.url).pathname;
const read = (path: string) => readFileSync(join(root, path), "utf8");

test("popup gate: busy until the announcement popup says otherwise, listeners hear each real change once", () => {
  assert.equal(isAnnouncementPopupBusy(), true);
  let calls = 0;
  const off = subscribeAnnouncementPopupBusy(() => calls++);
  setAnnouncementPopupBusy(false);
  setAnnouncementPopupBusy(false);
  assert.equal(isAnnouncementPopupBusy(), false);
  assert.equal(calls, 1);
  off();
  setAnnouncementPopupBusy(true);
  assert.equal(calls, 1);
});

test("the prior-visit snapshot is taken before anything else runs", () => {
  const firstImport = read("src/main.tsx").match(/^import\s[^;]*;/m)?.[0];
  assert.equal(firstImport, 'import "@/features/whatsNew/firstVisit";');
  const snap = read("src/features/whatsNew/firstVisit.ts");
  const imports = snap.match(/^import\s.*$/gm) ?? [];
  assert.ok(imports.every((l) => /from "\.\/decide"/.test(l)), "firstVisit imports only ./decide");
});

test("whatsNew makes no network requests", () => {
  const dir = "src/features/whatsNew";
  for (const f of readdirSync(join(root, dir))) {
    const s = read(join(dir, f));
    assert.doesNotMatch(s, /@\/services|@\/lib\/supabase|\bfetch\(|supabase\./, f);
  }
});

test("AppShell mounts the popup after the announcement popup", () => {
  const shell = read("src/layouts/AppShell.tsx");
  assert.match(shell, /<AnnouncementPopup \/>[\s\S]*<WhatsNewPopup \/>/);
});

test("the announcement popup releases the gate when it decides, closes or fails", () => {
  const s = read("src/features/announcements/AnnouncementPopup.tsx");
  assert.match(s, /import \{ setAnnouncementPopupBusy \} from "\.\/popupGate";/);
  const calls = s.match(/setAnnouncementPopupBusy\(false\)/g) ?? [];
  assert.ok(calls.length >= 3, `decide-nothing, closed and boundary failure (found ${calls.length})`);
  assert.match(s, /componentDidCatch[\s\S]*?setAnnouncementPopupBusy\(false\)/);
});

test("the popup waits for the gate and decides once", () => {
  const s = read("src/features/whatsNew/WhatsNewPopup.tsx");
  assert.match(s, /useSyncExternalStore\(subscribeAnnouncementPopupBusy, isAnnouncementPopupBusy\)/);
  assert.match(s, /if \(busy \|\| decided\.current\) return;/);
  assert.match(s, /isAndroidApp\(\)/);
});

test("menu entry sits right after ตั้งค่า in the Sidebar and the drawer", () => {
  const side = read("src/components/layout/Sidebar.tsx");
  assert.match(side, /\{to === SETTINGS_PATH && \(\s*<li>\s*<WhatsNewButton \/>\s*<\/li>\s*\)\}/);
  assert.match(read("src/components/layout/MobileDrawer.tsx"), /\{to === SETTINGS_PATH && <WhatsNewButton onClose=\{onClose\} \/>\}/);
  assert.match(read("src/components/layout/nav.tsx"), /export const SETTINGS_PATH = "\/settings";/);
  for (const f of ["Sidebar", "MobileDrawer"]) {
    const n = (read(`src/components/layout/${f}.tsx`).match(/<WhatsNewButton/g) ?? []).length;
    assert.equal(n, 1, `${f}: one entry only`);
  }
});
