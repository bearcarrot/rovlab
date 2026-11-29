import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run: node --experimental-strip-types --test tests/ui/adminNavBadge.test.ts
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("menu /admin badge counts new contact messages AND pending Verified Rank requests", () => {
  const nav = read("src/components/layout/nav.tsx");
  assert.match(nav, /export function NavItemBadge\(\{ to, patchUnread, contactNew, rankPending = 0 \}/);
  assert.match(nav, /const adminCount = contactNew \+ rankPending;/);
  assert.match(nav, /if \(to === "\/admin" && adminCount > 0\)/);
  assert.match(nav, /คำขอ Verified Rank รอตรวจ \{rankPending\}/);
  for (const f of ["Sidebar", "MobileDrawer"]) {
    const s = read(`src/components/layout/${f}.tsx`);
    assert.match(s, /const rankPending = useAdminPendingRankCount\(\);/, f);
    assert.match(s, /<NavItemBadge to=\{to\} patchUnread=\{patchUnread\} contactNew=\{contactNew\} rankPending=\{rankPending\} \/>/, f);
  }
});

test("pending-rank count: one shared request for Sidebar, drawer and AdminHub, admins only, no polling", () => {
  const s = read("src/features/auth/useAdminQueueCounts.ts");
  assert.match(s, /export function fetchPendingRankCount\(force: boolean\): Promise<number>/);
  assert.match(s, /if \(!force && rankInflight && now - rankInflight\.at < 3000\) return rankInflight\.p;/);
  assert.match(s, /export function useAdminPendingRankCount\(\): number/);
  assert.match(s, /fetchPendingRankCount\(force\)/, "AdminHub's queue counts reuse the shared request");
  assert.match(s, /const onChanged = \(\) => void load\(true\);/, "after a review AdminHub fetches fresh");
  assert.doesNotMatch(s, /setInterval|channel\(/);
  const hook = s.slice(s.indexOf("export function useAdminPendingRankCount"));
  assert.match(hook, /if \(!isAdmin\)/);
  assert.match(hook, /ADMIN_QUEUE_COUNTS_CHANGED/);
  assert.match(hook, /visibilitychange/);
});
