import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  ADMIN_COUNTS_CHANGED,
  NO_ADMIN_COUNTS,
  adminCountParts,
  adminMenuTotal,
  isMissingFunction,
  parseAdminMenuCounts,
} from "../../src/features/auth/adminMenuCounts.ts";

// Run: node --experimental-strip-types --test tests/ui/adminNavBadge.test.ts
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("parse: the RPC's snake_case keys, junk becomes 0", () => {
  assert.deepEqual(parseAdminMenuCounts({ contact: 3, verified_rank: "2", coach: null, community_reports: -1 }), {
    contact: 3, verifiedRank: 2, coach: 0, communityReports: 0,
  });
  assert.deepEqual(parseAdminMenuCounts(null), NO_ADMIN_COUNTS);
  assert.deepEqual(parseAdminMenuCounts("x"), NO_ADMIN_COUNTS);
  assert.equal(adminMenuTotal({ contact: 1, verifiedRank: 2, coach: 3, communityReports: 4 }), 10);
});

test("screen-reader parts name only the queues that have something", () => {
  assert.deepEqual(adminCountParts({ contact: 2, verifiedRank: 0, coach: 1, communityReports: 3 }), [
    "ข้อความติดต่อใหม่ 2 รายการ",
    "รีวิว Coach AI รอตรวจ 1 รายการ",
    "รายงาน Community ใหม่ 3 รายการ",
  ]);
  assert.deepEqual(adminCountParts(NO_ADMIN_COUNTS), []);
});

test("fallback only when the RPC does not exist yet (frontend deployed before the migration)", () => {
  assert.equal(isMissingFunction({ code: "PGRST202" }), true);
  assert.equal(isMissingFunction({ code: "P0001" }), false);
  assert.equal(isMissingFunction(null), false);
  assert.equal(ADMIN_COUNTS_CHANGED, "rovlab:admin-counts-changed");
});

test("one shared request for the menu and the AdminHub tabs: admins only, deduplicated, no polling", () => {
  const s = read("src/features/auth/useAdminMenuCounts.ts");
  assert.match(s, /supabase\.rpc\("admin_menu_counts"\)/);
  assert.match(s, /if \(!force && inflight && now - inflight\.at < 3000\) return inflight\.p;/);
  assert.match(s, /if \(isMissingFunction\(error\)\) return legacyCounts\(\);/);
  assert.match(s, /communityReports: 0/, "legacy fallback has no community count");
  assert.doesNotMatch(s, /setInterval|\.channel\(/);
  const hook = s.slice(s.indexOf("export function useAdminMenuCounts"));
  assert.match(hook, /if \(!isAdmin\)/);
  assert.match(hook, /if \(document\.visibilityState === "visible"\) load\(false\);/);
  assert.match(hook, /const onChanged = \(\) => load\(true\);/);
  assert.match(hook, /window\.addEventListener\(ADMIN_COUNTS_CHANGED, onChanged\);/);
});

test("menu badge = sum of all four queues, in the Sidebar and the drawer", () => {
  const nav = read("src/components/layout/nav.tsx");
  assert.match(nav, /export function NavItemBadge\(\{ to, patchUnread, admin = NO_ADMIN_COUNTS \}/);
  assert.match(nav, /const adminCount = adminMenuTotal\(admin\);/);
  assert.match(nav, /if \(to === "\/admin" && adminCount > 0\)/);
  assert.match(nav, /adminCountParts\(admin\)\.join\(" · "\)/);
  for (const f of ["Sidebar", "MobileDrawer"]) {
    const s = read(`src/components/layout/${f}.tsx`);
    assert.match(s, /const adminCounts = useAdminMenuCounts\(\);/, f);
    assert.match(s, /<NavItemBadge to=\{to\} patchUnread=\{patchUnread\} admin=\{adminCounts\} \/>/, f);
  }
});

test("AdminHub tabs: badges for Verified Rank, Coach AI, contact and Community reports from the same counts", () => {
  const s = read("src/pages/AdminHub.tsx");
  assert.match(s, /const adminCounts = useAdminMenuCounts\(\);/);
  for (const [mode, key] of [["rank", "verifiedRank"], ["coach", "coach"], ["contact", "contact"], ["reports", "communityReports"]]) {
    assert.match(s, new RegExp(`${mode}: \\["${key}", "[^"]+"\\]`), mode);
  }
});

test("every admin page that changes a queue refreshes the badges; the old per-queue hooks are gone", () => {
  for (const p of ["AdminContact", "AdminVerifiedRank", "AdminCoachFeedback", "AdminContentReports"]) {
    const s = read(`src/pages/${p}.tsx`);
    assert.match(s, /window\.dispatchEvent\(new Event\(ADMIN_COUNTS_CHANGED\)\)/, p);
  }
  assert.equal(existsSync(new URL("../../src/features/auth/useAdminContactCount.ts", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../src/features/auth/useAdminQueueCounts.ts", import.meta.url)), false);
});
