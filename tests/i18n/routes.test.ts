import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PACK_NAMES } from "../../src/i18n/packs.ts";

// Run: node --experimental-strip-types --test tests/i18n/routes.test.ts

const app = readFileSync(new URL("../../src/App.tsx", import.meta.url), "utf8");
const calls = [...app.matchAll(/const (\w+) = lazyNamed\(\(\) => import\("[^"]+"\), "\w+"(?:, "(\w+)")?\)/g)].map((m) => [m[1], m[2]] as const);

const EXPECTED: Record<string, string | undefined> = {
  Heroes: "heroes", HeroDetail: "heroes", TierList: "tierlist", CounterPick: "counter", Combos: "combo",
  DraftAssistant: "draft", Matchup: "matchup", ItemBuild: "build", BuildDetail: "build", BuildEditor: "build",
  GameData: "gamedata", GameDataDetail: "gamedata", PatchNotes: "gamedata", Matches: "matches", FindFriend: "friends",
  Profile: "profile", PlayerProfile: "profile", UserByHandle: "profile", Favorites: "profile",
  Login: "auth", Register: "auth", ForgotPassword: "auth", ResetPassword: "auth", Stats: "stats", MacroPlanner: "macro", MacroSharedView: "macro", MacroCommunity: "macro",
  Learn: "learn", GuideDetail: "learn", GuideEditor: "learn", MyGuides: "learn", Feed: "feed", Notifications: "feed",
  PrivacyPolicy: "legal", TermsOfUse: "legal", Disclaimer: "legal", DataSources: "legal", CommunityGuidelines: "legal",
  Contact: "misc", DiscordLink: "misc", Settings: "misc", NotFound: "misc", AdminHub: undefined,
};

test("every lazy route names its English pack (AdminHub has none)", () => {
  assert.equal(calls.length, (app.match(/lazyNamed\(\(\) => import/g) ?? []).length, "every lazyNamed call is in the expected shape");
  assert.deepEqual(Object.fromEntries(calls), EXPECTED);
  for (const [, pack] of calls) if (pack) assert.ok((PACK_NAMES as readonly string[]).includes(pack), pack);
});

test("each pack name has exactly one file in src/i18n/en/", () => {
  const files = readdirSync(new URL("../../src/i18n/en/", import.meta.url)).sort();
  assert.deepEqual(files, [...PACK_NAMES].map((n) => `${n}.ts`).sort());
});

test("a route with a pack also loads the common pack, in parallel with the page chunk", () => {
  assert.match(app, /loadPacks\(pack \? \[pack, "common"\] : \[\]\)/);
  assert.match(app, /Promise\.all\(\[load\(\), loadPacks\(/);
});
