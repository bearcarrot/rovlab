import test from "node:test";
import assert from "node:assert/strict";
import {
  answerDeclaration,
  answerQuality,
  languageRetryPrompt,
} from "../../supabase/functions/ai-coach/liveCoach.ts";

test("Live Coach keeps accepting natural Thai answers", () => {
  const answer = "ควรรอให้ศัตรูใช้สกิลควบคุมก่อน แล้วค่อยเข้าเปิดไฟต์ร่วมกับทีม";
  assert.deepEqual(answerQuality(answer, "th"), []);
});

test("Live Coach accepts natural English answers", () => {
  const answer = "Wait for the enemy to use their crowd control skill, then engage together with your team.";
  assert.deepEqual(answerQuality(answer, "en"), []);
});

test("Live Coach rejects Thai output when English is selected", () => {
  const answer = "ควรรอให้ศัตรูใช้สกิลควบคุมก่อน แล้วค่อยเข้าเปิดไฟต์ร่วมกับทีม";
  assert.ok(answerQuality(answer, "en").includes("answer_not_english"));
});

test("Live Coach rejects English output when Thai is selected", () => {
  const answer = "Wait for the enemy to use their crowd control skill, then engage together with your team.";
  assert.ok(answerQuality(answer, "th").includes("answer_not_thai"));
});

test("Live Coach rejects invalid placeholders in either language", () => {
  assert.ok(answerQuality("The answer is undefined and should not be shown to the player.", "en").includes("invalid_placeholder"));
  assert.ok(answerQuality("คำตอบนี้มีค่า undefined ซึ่งไม่ควรแสดงให้ผู้เล่นเห็น", "th").includes("invalid_placeholder"));
});

test("Live Coach function declaration follows the selected language", () => {
  assert.match(answerDeclaration("en").description, /English/);
  assert.match(answerDeclaration("en").parameters.properties.answer.description, /English/);
  assert.match(answerDeclaration("th").description, /ภาษาไทย/);
  assert.match(answerDeclaration("th").parameters.properties.answer.description, /ภาษาไทย/);
});

test("Live Coach quality retry prompt follows the selected language", () => {
  assert.match(languageRetryPrompt("en", ["answer_not_english"]), /natural, clear English/);
  assert.match(languageRetryPrompt("th", ["answer_not_thai"]), /ภาษาไทย/);
});
