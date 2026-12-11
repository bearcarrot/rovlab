import assert from "node:assert/strict";
import test from "node:test";
import { COACH_EN_RULE, COACH_SYSTEM_PROMPT, coachSystemPrompt } from "../../supabase/functions/ai-coach/prompt.ts";

test("Coach AI consistently uses player-facing CC terminology and English catalog names", () => {\n  assert.match(COACH_SYSTEM_PROMPT, /ชื่อฮีโร่และไอเทมทุกตัวต้องใช้ภาษาอังกฤษ/);\n  assert.match(COACH_SYSTEM_PROMPT, /Soul Scroll/);\n  assert.match(COACH_SYSTEM_PROMPT, /Patch History/);\n  assert.match(COACH_SYSTEM_PROMPT, /คู่มือที่เผยแพร่แล้ว/);
  assert.match(COACH_SYSTEM_PROMPT, /ใช้คำว่า CC เป็นมาตรฐานเสมอ/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามเปลี่ยนเป็น พลังควบคุมฝูงชน/);
  assert.match(COACH_SYSTEM_PROMPT, /ประเภท CC/);
});

test("Coach AI identifies skill slots only from supplied mappings", () => {
  assert.match(COACH_SYSTEM_PROMPT, /ใช้เฉพาะ slotLabel ที่มีให้เท่านั้น/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามเดาช่องสกิลจากชื่อหรือลำดับรายการ/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามแต่งชื่อสกิล ช่องสกิล/);
});

test("Coach AI explains combos as supported, actionable sequences", () => {
  assert.match(COACH_SYSTEM_PROMPT, /ใครเริ่มจังหวะ → ใช้สกิลใดต่อ → ผลที่ต้องการ/);
  assert.match(COACH_SYSTEM_PROMPT, /ไม่สร้างลำดับคอมโบขึ้นเอง/);
});

test("Coach AI separates evidence from strategic estimates", () => {
  assert.match(COACH_SYSTEM_PROMPT, /แยกข้อเท็จจริงจากข้อมูลที่ส่งมา/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามเขียนการประเมินให้ดูเหมือนเป็นค่าสถิติ/);
});

test("Coach AI gives practical counterplay and grounded game plans", () => {
  assert.match(COACH_SYSTEM_PROMPT, /การกระทำที่ผู้เล่นทำได้จริง/);
  assert.match(COACH_SYSTEM_PROMPT, /ต้องสัมพันธ์กับองค์ประกอบทีมและข้อมูลช่วงเกม/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามแนะนำให้รีบจบเกมหรือยื้อเกมโดยไม่มีเหตุผล/);
});

test("Coach AI may omit unsupported analysis instead of inventing content", () => {
  assert.match(COACH_SYSTEM_PROMPT, /หรือเว้นประเด็นนั้น/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามเติมคำตอบให้ดูครบทุกหัวข้อ/);
});


test("Universal Coach supports freeform RoV questions and distinguishes general knowledge from LAB facts", () => {
  assert.match(COACH_SYSTEM_PROMPT, /รองรับคำถามอิสระทุกหัวข้อ/);
  assert.match(COACH_SYSTEM_PROMPT, /รองรับคำถามได้ทุกเรื่อง/);
  assert.match(COACH_SYSTEM_PROMPT, /ไม่บังคับให้ตรงกับ Quick Chat/);
  assert.match(COACH_SYSTEM_PROMPT, /ความรู้ทั่วไป/);
  assert.match(COACH_SYSTEM_PROMPT, /ไม่ใช่ข้อมูลที่ตรวจสอบจากฐานข้อมูล/);
  assert.match(COACH_SYSTEM_PROMPT, /อาจล้าสมัยตามแพตช์/);
});

test("Coach grounds balance and combo answers in the supplied page context", () => {
  assert.match(COACH_SYSTEM_PROMPT, /context มี balanceChanges/);
  assert.match(COACH_SYSTEM_PROMPT, /context มี combos/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามแต่งลำดับสกิล/);
});

test("freeform context nesting and supplied-build restrictions are scoped to the question", () => {
  assert.match(COACH_SYSTEM_PROMPT, /ข้อมูลหน้าปัจจุบันอยู่ใต้ page/);
  assert.match(COACH_SYSTEM_PROMPT, /เมื่อผู้ใช้ถามถึงบิลด์ที่ให้มา/);
});

test("Coach AI grounds patch-note answers in the latest supplied database snapshot", () => {
  assert.match(COACH_SYSTEM_PROMPT, /Patch Notes ล่าสุดจากฐานข้อมูล RoV LAB/);
  assert.match(COACH_SYSTEM_PROMPT, /ห้ามเดารายละเอียดจากความจำหรือแพตช์เก่า/);
  assert.match(COACH_SYSTEM_PROMPT, /omittedChanges/);
});

test("coachSystemPrompt keeps the Thai prompt for Thai players", () => {
  assert.equal(coachSystemPrompt("th"), COACH_SYSTEM_PROMPT);
});

test("coachSystemPrompt adds the English override for English players", () => {
  assert.equal(
    COACH_EN_RULE,
    "Language override: the player chose English. Answer entirely in natural, simple English. Keep hero, item, skill, rune, enchantment and spell names exactly as given. Where the rules above fix Thai wording (for example CC types), use the usual English game terms instead (CC, knock-up, stun, slow, push, pull). Context data may be in Thai: translate it as you explain.",
  );
  const en = coachSystemPrompt("en");
  assert.ok(en.startsWith(COACH_SYSTEM_PROMPT + "\n"));
  assert.ok(en.endsWith(COACH_EN_RULE));
  assert.notEqual(en, COACH_SYSTEM_PROMPT, "different prompts give different cache keys");
});
