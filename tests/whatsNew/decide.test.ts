import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SEEN_KEY,
  compareVersions,
  hasPriorVisit,
  readSeen,
  releasesToShow,
  seenAfter,
  storageKeys,
  visibleReleases,
  writeSeen,
} from "../../src/features/whatsNew/decide.ts";
import type { Release, ReleaseItem } from "../../src/features/whatsNew/releases.ts";

// Run: node --experimental-strip-types --test tests/whatsNew/decide.test.ts

const R = (version: string, items: (string | ReleaseItem)[]): Release => ({
  version,
  date: "2026-11-28",
  items: items.map((t) => (typeof t === "string" ? { text: t } : t)),
});
const RELEASES = [R("1.4.0", ["d"]), R("1.3.0", ["c", { text: "บริจาค", hideInAndroidApp: true }]), R("1.2.0", ["a"])];
const show = (seen: string | null | undefined, priorVisit: boolean, androidApp = false, releases = RELEASES) =>
  releasesToShow({ releases, seen, priorVisit, androidApp }).map((r) => r.version);

test("compareVersions orders x.y.z numerically", () => {
  assert.ok(compareVersions("1.10.0", "1.9.0") > 0);
  assert.equal(compareVersions("1.3.0", "1.3.0"), 0);
  assert.ok(compareVersions("1.2.2", "1.3.0") < 0);
  assert.ok(compareVersions("2.0.0", "1.99.99") > 0);
});

test("first visit (nothing seen, never used the site) shows nothing", () => {
  assert.deepEqual(show(null, false), []);
});

test("someone who used the site before this feature sees only the current release", () => {
  assert.deepEqual(show(null, true), ["1.4.0"]);
});

test("after an older version: every release newer than the seen one, newest first", () => {
  assert.deepEqual(show("1.2.2", false), ["1.4.0", "1.3.0"]);
  assert.deepEqual(show("1.3.0", false), ["1.4.0"]);
});

test("already seen, or seen a newer version (rollback): nothing", () => {
  assert.deepEqual(show("1.4.0", true), []);
  assert.deepEqual(show("1.5.0", true), []);
});

test("a corrupt seen value counts as nothing seen", () => {
  assert.deepEqual(show("abc", true), ["1.4.0"]);
  assert.deepEqual(show("abc", false), []);
});

test("storage unavailable: nothing, because it could not remember and would show on every visit", () => {
  assert.deepEqual(show(undefined, true), []);
});

test("Android app hides donation items and skips releases left empty", () => {
  const releases = [R("1.3.0", [{ text: "บริจาค", hideInAndroidApp: true }]), R("1.2.0", ["a"])];
  assert.deepEqual(show("1.2.0", false, true, releases), []);
  assert.deepEqual(show("1.2.0", false, false, releases), ["1.3.0"]);
  assert.deepEqual(
    visibleReleases(RELEASES, true).find((r) => r.version === "1.3.0")!.items.map((i) => i.text),
    ["c"],
  );
});

test("a current release with nothing to announce shows nothing", () => {
  assert.deepEqual(show("1.2.0", true, false, [R("1.2.1", []), R("1.2.0", ["a"])]), []);
});

test("prior visit = any RoV LAB or Supabase key except the theme key index.html writes and the seen key", () => {
  assert.equal(hasPriorVisit([]), false);
  assert.equal(hasPriorVisit(["rovlab:settings:theme"]), false);
  assert.equal(hasPriorVisit([SEEN_KEY, "unrelated"]), false);
  assert.equal(hasPriorVisit(["rovlab:cache:v2:site:announcements"]), true);
  assert.equal(hasPriorVisit(["rovlab.rank"]), true);
  assert.equal(hasPriorVisit(["sb-abcd-auth-token"]), true);
});

test("storage helpers fail closed when storage is missing or throws", () => {
  const boom = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, get length(): number { throw new Error("blocked"); }, key: () => null };
  assert.equal(readSeen(null), undefined);
  assert.equal(readSeen(boom), undefined);
  assert.equal(writeSeen(boom, "1.3.0"), false);
  assert.equal(storageKeys(boom), null);
  assert.equal(storageKeys(null), null);

  const data = new Map<string, string>([["a", "1"], [SEEN_KEY, "1.2.0"]]);
  const ok = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    get length() { return data.size; },
    key: (i: number) => [...data.keys()][i] ?? null,
  };
  assert.equal(readSeen(ok), "1.2.0");
  assert.equal(writeSeen(ok, "1.3.0"), true);
  assert.equal(data.get(SEEN_KEY), "1.3.0");
  assert.deepEqual(storageKeys(ok), ["a", SEEN_KEY]);
});

test("seen becomes the current version, except it never moves backwards (rollback deploy)", () => {
  assert.equal(seenAfter(null, "1.3.0"), "1.3.0");
  assert.equal(seenAfter("junk", "1.3.0"), "1.3.0");
  assert.equal(seenAfter("1.2.0", "1.3.0"), "1.3.0");
  assert.equal(seenAfter("1.3.0", "1.3.0"), null);
  assert.equal(seenAfter("1.4.0", "1.3.0"), null);
  assert.equal(seenAfter(undefined, "1.3.0"), null);
});

test("language choice alone is not a prior visit", () => {
  assert.equal(hasPriorVisit(["rovlab:settings:lang"]), false);
});
