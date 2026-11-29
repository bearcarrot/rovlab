import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

// Each mapper reads the exact column its RPC returns (20261128130000_supporter_badge.sql) through the strict helper.
const MAPPERS: [file: string, expr: RegExp, times?: number][] = [
  ["src/services/community.ts", /isSupporter: readSupporterFlag\(r\.is_supporter\)/g, 2], // list_comments + following_feed
  ["src/services/community.ts", /actorIsSupporter: readSupporterFlag\(r\.actor_is_supporter\)/g],
  ["src/services/profile.ts", /isSupporter: readSupporterFlag\(row\.is_supporter\)/g],
  ["src/services/publicAuthors.ts", /isSupporter: readSupporterFlag\(row\.is_supporter\)/g],
  ["src/services/userBuilds.ts", /isSupporter: readSupporterFlag\(a\.is_supporter\)/g],
  ["src/services/combos.ts", /authorIsSupporter: readSupporterFlag\(m\.author_is_supporter\)/g],
  ["src/services/draftSeries.ts", /isSupporter: readSupporterFlag\(r\.is_supporter\)/g],
  ["src/services/userTierLists.ts", /isSupporter: readSupporterFlag\(r\.is_supporter\)/g],
  ["src/features/draft/CommunityDraftSpotlight.tsx", /isSupporter: readSupporterFlag\(r\.is_supporter\)/g],
  ["src/services/adminUsers.ts", /isSupporter: readSupporterFlag\(d\.is_supporter\)/g],
];

test("every author mapper reads its supporter column through readSupporterFlag", () => {
  for (const [file, expr, times = 1] of MAPPERS) {
    const hits = read(file).match(expr)?.length ?? 0;
    assert.equal(hits, times, `${file}: ${expr}`);
  }
});

test("combos default to no badge until the meta RPC answers", () => {
  assert.match(read("src/services/combos.ts"), /authorIsSupporter: false/);
});

test("own-status and admin RPC wrappers exist with the agreed signatures", () => {
  const profile = read("src/services/profile.ts");
  assert.match(profile, /export async function getMySupporterStatus\(\): Promise<boolean>/);
  assert.match(profile, /rpc\("get_my_supporter_status"\)/);
  const admin = read("src/services/adminUsers.ts");
  assert.match(admin, /export async function setSupporter\(id: string, on: boolean, note: string\): Promise<void>/);
  assert.match(admin, /rpc\("admin_set_supporter", \{ p_id: id, p_on: on, p_note: note \}\)/);
});
