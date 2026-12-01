import { test } from "node:test";
import assert from "node:assert/strict";
import { createSyncThrottle, SYNC_EVERY_MS, type StorageLike } from "../../src/features/announcements/dismissals.ts";

// Run: node --experimental-strip-types --test tests/announcements/syncThrottle.test.ts

function memoryStorage(): StorageLike {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
}

test("first load syncs; a reload right after a successful sync skips the server read", () => {
  let now = 1_000_000;
  const th = createSyncThrottle(memoryStorage(), () => now);
  assert.equal(th.due("u1", 3, 0), true);
  th.mark("u1", 3);
  now += 60_000;
  assert.equal(th.due("u1", 3, 0), false);
});

test("syncs again after the interval, for another account, with pending pushes, or when local dismissals changed", () => {
  let now = 0;
  const th = createSyncThrottle(memoryStorage(), () => now);
  th.mark("u1", 3);
  assert.equal(th.due("u2", 3, 0), true, "another account");
  assert.equal(th.due("u1", 3, 1), true, "pending pushes");
  assert.equal(th.due("u1", 4, 0), true, "dismissed something while signed out");
  now = SYNC_EVERY_MS;
  assert.equal(th.due("u1", 3, 0), true, "interval elapsed");
});

test("no storage, corrupt storage or throwing storage behaves like before (always sync)", () => {
  assert.equal(createSyncThrottle(null).due("u1", 0, 0), true);
  const corrupt: StorageLike = { getItem: () => "{not json", setItem: () => {} };
  assert.equal(createSyncThrottle(corrupt).due("u1", 0, 0), true);
  const throwing: StorageLike = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  const th = createSyncThrottle(throwing);
  assert.doesNotThrow(() => th.mark("u1", 0));
  assert.equal(th.due("u1", 0, 0), true);
});
