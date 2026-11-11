import assert from "node:assert/strict";
import test from "node:test";
import { COACH_SYSTEM_PROMPT } from "../../supabase/functions/ai-coach/prompt.ts";

test("Coach AI consistently uses player-facing CC terminology", () => {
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
