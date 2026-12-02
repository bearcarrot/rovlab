import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pickVideos,
  titleMentionsHero,
  decodeEntities,
  hasBannedTerm,
  hasThaiEvidence,
  sanitizeCached,
  type HeroVideo,
  type YtSearchItem,
} from "../../supabase/functions/hero-videos/filter.ts";

// Run: node --experimental-strip-types --test tests/videos/filter.test.ts  (Node >= 22.6, no extra deps)
const vid = (id: string, title: string, publishedAt: string, extra: Partial<NonNullable<YtSearchItem["snippet"]>> = {}): YtSearchItem => ({
  id: { videoId: id },
  snippet: {
    title,
    description: "",
    channelTitle: "Chan",
    channelId: "c1",
    publishedAt,
    thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } },
    ...extra,
  },
});
const D = "2026-10-01T00:00:00Z";
const ids = (items: YtSearchItem[], names = ["Airi"]) => pickVideos(items, names).map((v) => v.id);

test("V1 keeps only videos naming the hero AND RoV, newest first", () => {
  const items = [
    vid("a", "Airi ROV build guide เทคนิค", "2026-10-01T00:00:00Z"),
    vid("b", "Airi cosplay เทคนิค", "2026-10-10T00:00:00Z"), // no RoV marker
    vid("c", "สอนเล่น Airi RoV season 40", "2026-10-05T00:00:00Z"),
    vid("d", "Valhein RoV montage เทคนิค", "2026-10-12T00:00:00Z"), // other hero
  ];
  assert.deepEqual(pickVideos(items, ["Airi"]).map((v) => v.id), ["c", "a"]);
});

test("V2 hero name needs word boundaries (Ata must not match 'data')", () => {
  assert.equal(titleMentionsHero("Big data RoV tips", ["Ata"]), false);
  assert.equal(titleMentionsHero("Ata RoV tips", ["Ata"]), true);
  assert.equal(titleMentionsHero("Arena of Valor ata", ["Ata"]), true);
});

test("V3 marker can come from the description; names shorter than 3 chars are ignored", () => {
  const items = [vid("a", "สอนเล่น Airi guide", D, { description: "Arena of Valor tips" })];
  assert.equal(pickVideos(items, ["Airi"]).length, 1);
  assert.equal(pickVideos([vid("x", "สอนเล่น Ow RoV", D)], ["Ow"]).length, 0);
  assert.equal(pickVideos(items, []).length, 0);
});

test("V4 dedupes, drops upcoming streams, bad dates and non-https thumbnails", () => {
  const items = [
    vid("a", "สอนเล่น Airi RoV", "2026-10-01T00:00:00Z"),
    vid("a", "สอนเล่น Airi RoV", "2026-10-01T00:00:00Z"),
    vid("u", "สอนเล่น Airi RoV live soon", "2026-10-02T00:00:00Z", { liveBroadcastContent: "upcoming" }),
    vid("d", "สอนเล่น Airi RoV", "not-a-date"),
    vid("t", "สอนเล่น Airi RoV", "2026-10-03T00:00:00Z", { thumbnails: { medium: { url: "http://x/y.jpg" } } }),
  ];
  assert.deepEqual(pickVideos(items, ["Airi"]).map((v) => v.id), ["a"]);
});

test("V5 decodes HTML entities, matches curly apostrophes, respects limit of 6 and newest-first", () => {
  assert.equal(decodeEntities("Airi &amp; Zill&#39;s RoV"), "Airi & Zill's RoV");
  assert.equal(titleMentionsHero("Kil’Groth RoV", ["Kil'Groth"]), true);
  const many = Array.from({ length: 10 }, (_, i) => vid(`v${i}`, "สอนเล่น Airi RoV", `2026-10-${String(i + 1).padStart(2, "0")}T00:00:00Z`));
  const got = pickVideos(many, ["Airi"], 3);
  assert.equal(got.length, 3);
  assert.equal(got[0].id, "v9");
  const def = pickVideos(many, ["Airi"]); // default limit
  assert.equal(def.length, 6);
  assert.deepEqual(def.map((v) => v.id), ["v9", "v8", "v7", "v6", "v5", "v4"]);
});

test("V6 Thai teaching clips pass", () => {
  const items = [
    vid("a", "สอนเล่น Airi RoV เทคนิคการเล่นและการเล่นเลนมังกร", D),
    vid("b", "แอร์รี่ RoV ลงสกิลยังไงให้โหด", D),
  ];
  assert.deepEqual(ids(items, ["Airi", "แอร์รี่"]).sort(), ["a", "b"]);
});

test("V7 English hero name inside a Thai title passes; the English name alone is not Thai evidence", () => {
  assert.deepEqual(ids([vid("a", "Airi RoV สอนเล่นเทคนิคเก็บแต้ม", D)]), ["a"]);
  assert.equal(hasThaiEvidence({ title: "Airi RoV best build guide" }, ["Airi"]), false);
  // ชื่อฮีโร่ภาษาไทยอย่างเดียวก็ไม่ใช่หลักฐาน
  assert.deepEqual(ids([vid("n", "Airi แอร์รี่ RoV best build guide", D)], ["Airi", "แอร์รี่"]), []);
});

test("V8 English-only clips are dropped (title, description and channel all English)", () => {
  const items = [
    vid("a", "Airi RoV best build guide season 40", D, { description: "Arena of Valor Airi guide and tips", channelTitle: "ProGamer" }),
  ];
  assert.deepEqual(ids(items), []);
});

test("V9 other-language clips without Thai signals are dropped", () => {
  const items = [
    vid("vi", "Hướng dẫn chơi Airi RoV mùa 40", D),
    vid("jp", "Airi RoV 解説 ビルド", D),
    vid("ru", "Airi RoV гайд по сборке", D),
    vid("id", "Tutorial main Airi RoV season 40", D, { description: "Arena of Valor Indonesia" }),
  ];
  assert.deepEqual(ids(items), []);
});

test("V10 Thai evidence can come from a clearly Thai description or a Thai channel + description", () => {
  const thaiDesc = "ในคลิปนี้เราจะสอนเล่น Airi ตั้งแต่การออกของ การลงสกิล ไปจนถึงการจัดการทีมไฟต์ https://example.com/x";
  assert.deepEqual(ids([vid("a", "Airi RoV season 40 guide", D, { description: thaiDesc })]), ["a"]);
  assert.deepEqual(ids([vid("b", "Airi RoV season 40 guide", D, { description: "ในคลิปนี้ สอนเล่นเลนมังกร Arena of Valor", channelTitle: "ช่องเกมไทย" })]), ["b"]);
  // description ที่มีไทยนิดเดียวเมื่อเทียบกับอังกฤษ + ช่องอังกฤษ ไม่พอ
  assert.deepEqual(ids([vid("c", "Airi RoV guide", D, { description: "RoV Airi guide english commentary only subscribe สวัสดี" })]), []);
});

test("V11 Mod Skin / Mid Skin clips are dropped (case, separators, Thai)", () => {
  const titles = [
    "สอนเล่น Airi RoV Mid Skin",
    "สอนเล่น Airi RoV mid-skin ฟรี",
    "สอนเล่น Airi RoV MIDSKIN",
    "สอนเล่น Airi RoV Mod_Skin",
    "สอนเล่น Airi RoV Skin Hack",
    "สอนเล่น Airi RoV skin mod",
    "สอนเล่น Airi RoV มิดสกิน",
    "สอนเล่น Airi RoV มิด สกิน",
    "สอนเล่น Airi RoV สกินเถื่อน",
    "สอนเล่น Airi RoV โปรแกรมเปลี่ยนสกิน",
  ];
  assert.deepEqual(ids(titles.map((t, i) => vid(`m${i}`, t, D))), []);
});

test("V12 Hack / Cheat / Script clips are dropped (title)", () => {
  const titles = [
    "สอนเล่น Airi RoV hack",
    "สอนเล่น Airi RoV Map Hack",
    "สอนเล่น Airi RoV AUTO-HACK",
    "สอนเล่น Airi RoV cheat",
    "สอนเล่น Airi RoV script",
    "สอนเล่น Airi RoV Scripts ฟรี",
    "สอนเล่น Airi RoV wallhack",
  ];
  assert.deepEqual(ids(titles.map((t, i) => vid(`h${i}`, t, D))), []);
});

test("V13 Thai cheat-program clips are dropped", () => {
  const titles = [
    "แจกโปรแกรมโกง Airi RoV",
    "Airi RoV โปรแกรมช่วยเล่น เล่นง่าย",
    "Airi RoV โกงเกม ชนะทุกแมตช์",
    "Airi RoV แฮ็กเกม",
    "Airi RoV แฮกเกม",
    "Airi RoV สคริปต์โกง",
    "Airi RoV สคริปต์",
  ];
  assert.deepEqual(ids(titles.map((t, i) => vid(`t${i}`, t, D))), []);
});

test("V14 banned terms in the description drop the clip unless the context is a warning", () => {
  const t = "สอนเล่น Airi RoV เทคนิคเก็บแต้ม";
  assert.deepEqual(ids([vid("a", t, D, { description: "โหลด Mid Skin และ script ได้ที่ลิงก์" })]), []);
  assert.deepEqual(ids([vid("b", t, D, { description: "แจก map hack ฟรี" })]), []);
  assert.deepEqual(ids([vid("c", t, D, { description: "ฟรี โปรแกรมโกง ไม่โดนแบน undetected" })]), []);
  assert.deepEqual(ids([vid("ok", t, D, { description: "สอนเล่น Airi เน้นการเก็บแต้ม" })]), ["ok"]);
});

test("V15 warning / anti-cheat clips are not dropped just for mentioning cheats in the description", () => {
  const t = "สอนเล่น Airi RoV เทคนิคเก็บแต้ม";
  assert.deepEqual(ids([vid("a", t, D, { description: "ระวังโปรแกรมโกง hack ที่หลอกขโมยบัญชี วิธีป้องกันตัวเอง" })]), ["a"]);
  assert.deepEqual(ids([vid("b", t, D, { description: "Beware of cheat scripts. RoV anti-cheat will ban your account." })]), ["b"]);
  // เตือนแต่มีสัญญาณแจกโปรแกรม = ยังตัด
  assert.deepEqual(ids([vid("c", t, D, { description: "ระวังโดนแบน แต่โปรแกรมโกงของเรา undetected ดาวน์โหลดเลย" })]), []);
  // คำต้องห้ามใน title ตัดทันที แม้ description จะเป็นคำเตือน
  assert.deepEqual(ids([vid("d", "ระวัง cheat Airi RoV สอนเล่น", D, { description: "ป้องกันโดนโกง" })]), []);
});

test("V16 short hero names keep the original rule (< 3 chars never match, 3 chars use word boundary)", () => {
  assert.equal(titleMentionsHero("Ow RoV", ["Ow"]), false);
  assert.equal(titleMentionsHero("Ata RoV tips", ["Ata"]), true);
  assert.equal(titleMentionsHero("Big data RoV tips", ["Ata"]), false);
  assert.deepEqual(ids([vid("a", "สอนเล่น Ata RoV", D), vid("b", "สอนเล่น Big data RoV", D)], ["Ata"]), ["a"]);
  assert.deepEqual(ids([vid("o", "สอนเล่น Ow RoV", D)], ["Ow"]), []);
});

test("V17 banned-term word boundaries give no false positives", () => {
  for (const t of [
    "สอนเล่น Airi RoV description",
    "สอนเล่น Airi RoV javascript typescript",
    "สอนเล่น Airi RoV manuscript Hackett",
    "สอนเล่น Airi RoV hackathon",
    "สอนเล่น Airi RoV cheat sheet",
    "สอนเล่น Airi RoV life hack",
    "สอนเล่น Airi RoV midgame skin review",
    "สอนเล่น Airi RoV modern skinny",
  ]) {
    assert.equal(hasBannedTerm(t), false, t);
    assert.deepEqual(ids([vid("x", t, D)]), ["x"], t);
  }
  assert.equal(hasBannedTerm("Airi RoV Ｍｉｄ　Ｓｋｉｎ"), true); // full-width
});

test("V18 sanitizeCached drops cached clips that fail title-only checks", () => {
  const mk = (id: string, title: string): HeroVideo => ({ id, title, channel: "c", channelId: "c", publishedAt: D, thumbnail: "https://x/y.jpg" });
  const old = [mk("a", "สอนเล่น Airi RoV เทคนิค"), mk("b", "Airi RoV build guide"), mk("c", "สอนเล่น Airi RoV Mid Skin")];
  assert.deepEqual(sanitizeCached(old, ["Airi"]).map((v) => v.id), ["a"]);
});

test("cache TTL keeps ~130 heroes inside YouTube's 10,000 units/day (100 units per refresh)", async () => {
  const { cacheTtlHours, DEFAULT_TTL_HOURS, MIN_TTL_HOURS } = await import("../../supabase/functions/hero-videos/filter.ts");
  assert.equal(cacheTtlHours(undefined), DEFAULT_TTL_HOURS);
  assert.equal(cacheTtlHours(""), DEFAULT_TTL_HOURS);
  assert.equal(cacheTtlHours("abc"), DEFAULT_TTL_HOURS);
  assert.equal(cacheTtlHours("12"), MIN_TTL_HOURS, "a low secret is raised to the floor");
  assert.equal(cacheTtlHours("72"), 72);
  const unitsPerDay = (heroes: number, ttlHours: number) => heroes * 100 * (24 / ttlHours);
  assert.ok(unitsPerDay(130, MIN_TTL_HOURS) <= 10_000, "floor fits the quota");
  assert.ok(unitsPerDay(130, 24) > 10_000, "the old 24 h default did not");
});
