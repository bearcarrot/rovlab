import { test } from "node:test";
import assert from "node:assert/strict";
import { createPurgeQueue, needsAttention, outcomeFromStatus, purgeTables, type EdgePurgeTarget } from "../../src/lib/edgePurge.ts";

// Run: node --experimental-strip-types --test tests/lib/edgePurge.test.ts

test("outcomeFromStatus maps the Worker's purge responses", () => {
  assert.equal(outcomeFromStatus(200, { ok: true }), "ok");
  assert.equal(outcomeFromStatus(200, { ok: false }), "failed");
  assert.equal(outcomeFromStatus(405, null), "unavailable");
  assert.equal(outcomeFromStatus(404, null), "unavailable");
  assert.equal(outcomeFromStatus(501, { ok: false }), "disabled");
  assert.equal(outcomeFromStatus(401, {}), "denied");
  assert.equal(outcomeFromStatus(403, {}), "denied");
  assert.equal(outcomeFromStatus(429, {}), "rate_limited");
  assert.equal(outcomeFromStatus(502, {}), "failed");
});

test("only attempted-but-failed purges need the admin's attention", () => {
  assert.deepEqual(
    (["ok", "unavailable", "disabled", "denied", "rate_limited", "failed"] as const).filter(needsAttention),
    ["denied", "rate_limited", "failed"],
  );
});

// Manual timers so the test controls when the batch fires.
function manualTimers() {
  let pending: (() => void) | null = null;
  return {
    timers: {
      set: (fn: () => void) => { pending = fn; return 1 as unknown as ReturnType<typeof setTimeout>; },
      clear: () => { pending = null; },
    },
    fire: () => { const fn = pending; pending = null; fn?.(); },
    armed: () => pending !== null,
  };
}

test("saves within the delay become one purge with every table, and every caller gets the outcome", async () => {
  const sent: EdgePurgeTarget[] = [];
  const t = manualTimers();
  const q = createPurgeQueue(async (target) => { sent.push(target); return "ok"; }, 4000, t.timers);
  const a = q.add(["tier_list_entries"]);
  const b = q.add(["tier_lists", "tier_list_entries"]);
  assert.equal(sent.length, 0);
  t.fire();
  assert.deepEqual(await Promise.all([a, b]), ["ok", "ok"]);
  assert.deepEqual(sent, [["tier_list_entries", "tier_lists"]]);
  assert.equal(t.armed(), false);
});

test("'all' wins over individual tables; flush sends right away; an empty flush sends nothing", async () => {
  const sent: EdgePurgeTarget[] = [];
  const t = manualTimers();
  const q = createPurgeQueue(async (target) => { sent.push(target); return "ok"; }, 4000, t.timers);
  await q.flush();
  assert.equal(sent.length, 0);
  const p = q.add(["heroes"]);
  void q.add("all");
  await q.flush();
  assert.equal(await p, "ok");
  assert.deepEqual(sent, ["all"]);
});

test("a throwing sender resolves callers with 'failed' instead of leaving them hanging", async () => {
  const t = manualTimers();
  const q = createPurgeQueue(async () => { throw new Error("network"); }, 4000, t.timers);
  const p = q.add(["announcements"]);
  t.fire();
  assert.equal(await p, "failed");
});

test("purgeTables maps build child tables to item_builds and drops tables the Worker cannot purge", () => {
  const purgeable = new Set(["item_builds", "heroes", "announcements"]);
  assert.deepEqual(purgeTables(["item_build_items"], purgeable), ["item_builds"]);
  assert.deepEqual(purgeTables(["item_build_rune", "item_build_enchantments", "item_builds"], purgeable), ["item_builds"]);
  assert.deepEqual(purgeTables(["heroes", "user_builds", "profiles"], purgeable), ["heroes"]);
  assert.deepEqual(purgeTables([], purgeable), []);
});
