import { test } from "node:test";
import assert from "node:assert/strict";
import { recommendPicks } from "../../src/features/draft/analyzeTeam.ts";
import type { HeroSummary } from "../../src/types/hero.ts";

const hero = (slug: string): HeroSummary => ({
  id: slug,
  slug,
  name: slug,
  nameTh: slug,
  role: "fighter",
  lane: "slayer",
  difficulty: "easy",
  icon: "",
  stat: {
    patch: "test",
    gameUpdatedAt: null,
    rankTier: "",
    winRate: 0,
    pickRate: 0,
    banRate: 0,
    tier: "C",
    matches: 0,
    hasStats: false,
  },
});

test("favorite heroes receive a bounded recommendation bonus without changing stats", () => {
  const favorite = hero("favorite");
  const other = hero("other");
  const recs = recommendPicks([null, null, null, null, null], [other, favorite], {
    favoriteSlugs: new Set([favorite.slug]),
    limit: 2,
  });
  assert.equal(recs[0].hero.slug, "favorite");
  assert.equal(recs[0].score - recs[1].score, 1.25);
  assert.ok(recs[0].reasons.includes("ฮีโร่ที่คุณชื่นชอบ"));
  assert.equal(favorite.stat.winRate, 0);
  assert.equal(favorite.stat.pickRate, 0);
  assert.equal(favorite.stat.banRate, 0);
});

test("without favorite data, recommendation scoring remains unchanged", () => {
  const a = hero("a");
  const b = hero("b");
  const recs = recommendPicks([null, null, null, null, null], [a, b], { limit: 2 });
  assert.equal(recs[0].score, recs[1].score);
});
