import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isModSkillTitle, pickVideos, sanitizeCached, type HeroVideo, type YtSearchItem } from "../../supabase/functions/hero-videos/filter.ts";
import { isModSkillVideoTitle } from "../../src/lib/modSkillVideo.ts";

// #539: community "Mod Skill / สกิลมอด" YouTube videos must not show in Hero Detail; every other video stays.
// Titles marked "real" come from hero_video_cache in production (2026-12-07).

const MOD_SKILL_TITLES = [
  "Dimension Breaker Airi - HoN Mod Skill Spotlight บน Nomad #HoN #HoNReborn #Airi #ROV #VoidWing", // real
  "Dimension Breaker Airi มาลง HoN แล้ว! ⚔️ รีวิวสกิลมอดใหม่ #HoN #HoNReborn #Airi #ROV #VoidWing", // real
  "Airi ModSkill ROV",
  "Airi mod-skills ROV",
  "Airi MOD_SKILL ROV",
  "ＭＯＤ　ＳＫＩＬＬ Airi ROV", // full-width
  "Airi สกิล ม็อด ROV",
  "Airi ม็อด สกิล ROV",
  "Airi มอดสกิล ROV",
];

const OTHER_TITLES = [
  "RoV : Mganga สูตรลับตัวละครออฟเลน ผมหมดความอดทนกับซูพรีมโยนกันหน่อย !! - Hutton", // real: "ความอดทน" must not read as "มอด"
  "แจก! Tamyn Green | MOD RoV iOS Only", // real: a different kind of mod video, not part of #539
  "Airi สกิลใหม่ รีวิวเล่นจริง ROV",
  "Airi วิธีใช้สกิล 1 2 3 ROV",
  "Airi ทีมอดทน สกิลเด็ด ROV", // "ทีม อดทน" compacts to "ทีมอดทน": has "มอด" but no skill next to it
  "Model skill breakdown Airi ROV",
  "Modern skill tree Airi ROV",
  "Airi Mode skill ROV",
  "Airi build เล่นโหมด ranked ROV",
];

test("isModSkillTitle: Mod Skill / สกิลมอด titles match", () => {
  for (const title of MOD_SKILL_TITLES) assert.equal(isModSkillTitle(title), true, title);
});

test("isModSkillTitle: other videos (including a bare มอด inside ความอดทน) do not match", () => {
  for (const title of OTHER_TITLES) assert.equal(isModSkillTitle(title), false, title);
});

test("client copy and Edge Function copy agree on every title", () => {
  for (const title of [...MOD_SKILL_TITLES, ...OTHER_TITLES, ""]) {
    assert.equal(isModSkillVideoTitle(title), isModSkillTitle(title), title);
  }
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");
  for (const src of [read("supabase/functions/hero-videos/filter.ts"), read("src/lib/modSkillVideo.ts")]) {
    assert.ok(src.includes("/สกิลม็?อด|ม็?อดสกิล/"), "Thai pattern");
    assert.match(src, /mod\$\{SEP\}skills\?/, "Latin pattern");
  }
});

const item = (id: string, title: string, publishedAt: string): YtSearchItem => ({
  id: { videoId: id },
  snippet: {
    title,
    description: "วิดีโอรีวิว Airi ใน RoV ภาษาไทย",
    channelTitle: "VoidWing",
    channelId: "UC1",
    publishedAt,
    thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } },
  },
});

test("pickVideos: drops Mod Skill videos, keeps the rest in newest-first order", () => {
  const picked = pickVideos(
    [
      item("a", "Dimension Breaker Airi - HoN Mod Skill Spotlight บน Nomad #ROV", "2026-11-29T13:13:04Z"),
      item("b", "Airi สกิลใหม่ รีวิวเล่นจริง ROV", "2026-11-28T10:00:00Z"),
      item("c", "Dimension Breaker Airi มาลง HoN แล้ว! รีวิวสกิลมอดใหม่ #ROV", "2026-11-29T13:06:34Z"),
      item("d", "Airi วิธีเล่นเอาชนะทุกเกม ROV", "2026-11-30T09:00:00Z"),
    ],
    ["Airi"],
  );
  assert.deepEqual(picked.map((v) => v.id), ["d", "b"]);
});

test("pickVideos: without any Mod Skill title nothing else changes", () => {
  const picked = pickVideos([item("b", "Airi สกิลใหม่ รีวิวเล่นจริง ROV", "2026-11-28T10:00:00Z")], ["Airi"]);
  assert.equal(picked.length, 1);
  assert.equal(picked[0].id, "b");
});

test("sanitizeCached: old cache rows follow the same rule", () => {
  const row = (id: string, title: string): HeroVideo => ({ id, title, channel: "c", channelId: "u", publishedAt: "2026-11-28T10:00:00Z", thumbnail: "https://i.ytimg.com/x.jpg" });
  const kept = sanitizeCached(
    [row("a", "Airi - HoN Mod Skill Spotlight ROV รีวิวสกิลใหม่"), row("b", "Airi สกิลใหม่ รีวิวเล่นจริง ROV")],
    ["Airi"],
  );
  assert.deepEqual(kept.map((v) => v.id), ["b"]);
});

test("getHeroVideos filters API/edge-cache results on the client; skill data is untouched", () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../../${rel}`, import.meta.url)), "utf8");
  const svc = read("src/services/heroVideos.ts");
  assert.ok(svc.includes("load(slug).then(withoutModSkillVideos)"));
  assert.ok(svc.includes("isModSkillVideoTitle(v.title)"));
  const hero = read("src/pages/HeroDetail.tsx");
  assert.ok(!hero.includes("isModSkill"), "Hero Detail's ability list is not filtered by this rule");
});
