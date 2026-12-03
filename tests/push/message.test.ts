import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMessage, clip, type Claim } from "../../supabase/functions/push/message.ts";

// Run: node --experimental-strip-types --test tests/push/message.test.ts

const C = "0b8f3c4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
const reply = (over: Record<string, unknown> = {}): Claim => ({
  kind: "notification",
  payload: { type: "reply", actor: "สมชาย", excerpt: "บิลด์นี้ดีมาก", hero: "valhein", comment: C, ...over } as never,
  targets: [],
  more: false,
});

test("reply and mention, in the device's language, deep-linked to the comment", () => {
  assert.deepEqual(buildMessage(reply(), "th"), {
    title: "สมชาย ตอบกลับคอมเมนต์ของคุณ",
    body: "บิลด์นี้ดีมาก",
    url: `/heroes/valhein?c=${C}`,
    tag: `comment-${C}`,
  });
  assert.equal(buildMessage(reply(), "en")?.title, "สมชาย replied to your comment");
  assert.equal(buildMessage(reply({ type: "mention" }), "th")?.title, "สมชาย กล่าวถึงคุณในคอมเมนต์");
  assert.equal(buildMessage(reply({ type: "mention" }), "en")?.title, "สมชาย mentioned you in a comment");
  assert.equal(buildMessage(reply({ actor: "  " }), "en")?.title, "Someone replied to your comment");
});

test("only safe same-origin paths: anything odd falls back to /notifications", () => {
  assert.equal(buildMessage(reply({ hero: null }), "th")?.url, "/notifications");
  assert.equal(buildMessage(reply({ hero: "../admin" }), "th")?.url, "/notifications");
  assert.equal(buildMessage(reply({ hero: "//evil.com" }), "th")?.url, "/notifications");
  assert.equal(buildMessage(reply({ comment: "1 OR 1=1" }), "th")?.url, "/notifications");
});

test("nothing to say -> no message (comment hidden or read before the job ran)", () => {
  assert.equal(buildMessage({ kind: "notification", payload: null, targets: [], more: false }, "th"), null);
  assert.equal(buildMessage(reply({ type: "like" }), "th"), null);
  assert.equal(buildMessage({ kind: "announcement", payload: null, targets: [], more: false }, "th"), null);
});

test("announcement", () => {
  const a: Claim = {
    kind: "announcement",
    payload: { id: C, title: "แพตช์ใหม่มาแล้ว", excerpt: null, priority: "normal" },
    targets: [],
    more: false,
  };
  assert.deepEqual(buildMessage(a, "th"), { title: "แพตช์ใหม่มาแล้ว", body: "ประกาศจาก RoV LAB", url: "/", tag: `announcement-${C}` });
  assert.equal(buildMessage(a, "en")?.body, "RoV LAB announcement");
});

test("clip keeps Thai marks and emoji whole and the message small", () => {
  assert.equal(clip("  a \n\t b  ", 10), "a b");
  const thai = "ที่นี่".repeat(50); // every base letter carries a vowel/tone mark
  const out = clip(thai, 10);
  assert.equal(out, "ที่นี่".repeat(4) + "ที่…"); // 9 whole graphemes + ellipsis, no dangling mark
  assert.equal(clip("🔥".repeat(5), 3), "🔥🔥…");
  const long = buildMessage(reply({ excerpt: "ก".repeat(5000), actor: "x".repeat(500) }), "th")!;
  assert.ok(new TextEncoder().encode(JSON.stringify(long)).length < 1200);
});
