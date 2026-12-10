import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLatestPatchNotesContext,
  isPatchNotesQuestion,
  unavailablePatchNotesContext,
} from "../../supabase/functions/ai-coach/patchNotesContext.ts";

test("detects Thai and English patch-note questions", () => {
  for (const question of [
    "Patch Notes ล่าสุดมีอะไรบ้าง",
    "แพทล่าสุดมีอะไรบ้าง",
    "แพตล่าสุดมีอะไรบ้าง",
    "แพทล่าสุดบัฟใครบ้าง",
    "แพตช์ 12.10 ปรับอะไร",
    "ฮีโร่ตัวไหนโดนเนิฟ",
    "hotfix รอบล่าสุด",
  ]) assert.equal(isPatchNotesQuestion(question), true, question);
  assert.equal(isPatchNotesQuestion("รูอี้เล่นยังไง"), false);
});

test("builds latest patch context from release-date mapping and joined patch data", () => {
  const context = buildLatestPatchNotesContext(
    [
      { code: "12.10", released_at: "2026-12-10" },
      { code: "11.17", released_at: "2026-11-26" },
    ],
    [
      {
        hero_id: "hero-new",
        kind: "nerf",
        tag: "ลดความเสียหาย",
        reason: "ปรับลดพลังโจมตี",
        skill_changes: [{ slot: "สกิล 1", name: "ตัวอย่าง", content: "ก่อน → หลัง" }],
        changed_at: "2026-12-10",
        patches: { code: "11.17" },
      },
      {
        hero_id: "hero-old",
        kind: "buff",
        tag: null,
        reason: "เพิ่มความสามารถ",
        skill_changes: [],
        changed_at: "2026-11-26",
        patches: { code: "11.17" },
      },
    ],
    [
      { id: "hero-new", name: "Hero New", name_th: "ฮีโร่ใหม่" },
      { id: "hero-old", name: "Hero Old", name_th: "ฮีโร่เก่า" },
    ],
  );

  assert.equal(context.status, "available");
  assert.equal(context.latestPatch, "12.10");
  assert.equal(context.totalChanges, 1);
  assert.deepEqual(context.changes, [{
    hero: "ฮีโร่ใหม่",
    kind: "nerf",
    tag: "ลดความเสียหาย",
    reason: "ปรับลดพลังโจมตี",
    changedAt: "2026-12-10",
    skillChanges: [{ slot: "สกิล 1", name: "ตัวอย่าง", content: "ก่อน → หลัง" }],
  }]);
});

test("reports unavailable data instead of implying patch details", () => {
  assert.equal(unavailablePatchNotesContext().status, "unavailable");
  assert.equal(buildLatestPatchNotesContext([], [], []).status, "unavailable");
});

test("limits patch context size and reports omitted entries", () => {
  const changes = Array.from({ length: 20 }, (_, index) => ({
    hero_id: "hero",
    kind: "adjust",
    tag: "tag",
    reason: "x".repeat(300),
    skill_changes: [{ slot: "สกิล 1", content: "y".repeat(400) }],
    changed_at: "2026-12-10",
    patches: { code: "12.10" },
  }));
  const context = buildLatestPatchNotesContext(
    [{ code: "12.10", released_at: "2026-12-10" }],
    changes,
    [{ id: "hero", name: "Hero", name_th: "ฮีโร่" }],
  );
  assert.equal((context.changes as unknown[]).length, 12);
  assert.equal(context.omittedChanges, 8);
  assert.ok(JSON.stringify(context).length <= 5_600);
});
