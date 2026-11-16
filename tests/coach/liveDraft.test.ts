import { test } from "node:test";
import assert from "node:assert/strict";
import { formatLiveDraftArgs, validateLiveDraftArgs } from "../../supabase/functions/ai-coach/liveDraft.ts";

const context = {
  mine: ["Omen", "Zephys"],
  enemy: ["Riktor", "Krixi"],
  heroes: [
    { name: "Omen", team: "mine", lanes: ["slayer"] },
    { name: "Zephys", team: "mine", lanes: ["jungle"] },
    { name: "Riktor", team: "enemy", lanes: ["slayer", "roaming"] },
    { name: "Krixi", team: "enemy", lanes: ["mid"] },
  ],
};

function validArgs() {
  return {
    advantage: "insufficient_data",
    confidence: "low",
    verdict_reason: ["ข้อมูลสกิลยังไม่ครบ จึงยังสรุปความได้เปรียบไม่ได้"],
    strengths: ["Omen ใช้สกิล 1 ดึงศัตรูและเปิดจังหวะให้ทีมได้"],
    risks: ["Riktor มีสกิลที่เปลี่ยนผลตามพื้นที่"],
    combos: ["Omen ใช้สกิล 3 ตรึงเป้าหมาย แล้ว Zephys ใช้สกิล 3 ทำให้ลอยขึ้น"],
    counterplay: ["เว้นระยะจาก Riktor และรอให้เขาใช้สกิล 2 ก่อนเข้าปะทะ"],
    game_plan: {
      early: "Omen เน้นยืนเลนและสะสมค่าติดตัว",
      mid: "Zephys มองหาจังหวะเข้าถึงแนวหลัง",
      late: "Omen และ Zephys ประสานสกิลควบคุมเป้าหมาย",
    },
    data_gaps: ["ยังไม่มีข้อมูลสกิลของฮีโร่บางตัว"],
  };
}

test("accepts grounded Thai draft result with own-team combo", () => {
  assert.deepEqual(validateLiveDraftArgs(validArgs(), context), []);
});

test("rejects English-only model output", () => {
  const args = validArgs();
  args.strengths = ["Omen has strong damage and mobility."];
  args.verdict_reason = ["The team data is incomplete."];
  args.risks = ["Riktor has strong terrain control."];
  args.combos = [];
  args.counterplay = ["Wait for his second skill."];
  args.game_plan = { early: "Farm safely", mid: "Group for objectives", late: "Protect the carry" };
  args.data_gaps = ["Missing hero skills"];
  assert.ok(validateLiveDraftArgs(args, context).includes("not_thai_dominant"));
});

test("rejects enemy hero in our strengths and combos", () => {
  const args = validArgs();
  args.strengths = ["Riktor ใช้สกิล 2 ป้องกันทีมเราได้"];
  args.combos = ["Omen และ Riktor เปิดคอมโบร่วมกัน"];
  const errors = validateLiveDraftArgs(args, context);
  assert.ok(errors.includes("enemy_hero_in_our_strengths"));
  assert.ok(errors.includes("enemy_hero_in_our_combos"));
});

test("requires at least two of our heroes in each combo", () => {
  const args = validArgs();
  args.combos = ["Omen ใช้สกิล 3 เปิดไฟต์"];
  assert.ok(validateLiveDraftArgs(args, context).includes("combo_missing_two_our_heroes"));
});

test("validates swapped teams using the current team labels", () => {
  const swapped = {
    mine: ["Riktor", "Krixi"],
    enemy: ["Omen", "Zephys"],
    heroes: [
      { name: "Omen", team: "enemy", lanes: ["slayer"] },
      { name: "Zephys", team: "enemy", lanes: ["jungle"] },
      { name: "Riktor", team: "mine", lanes: ["slayer", "roaming"] },
      { name: "Krixi", team: "mine", lanes: ["mid"] },
    ],
  };
  const args = validArgs();
  args.strengths = ["Riktor ใช้ Battle Instinct ปรับตัวตามพื้นที่ได้"];
  args.combos = ["Riktor ใช้สกิล 1 เปิดจังหวะ แล้ว Krixi ใช้ Nature's Wrath ควบคุมเป้าหมาย"];
  args.game_plan = {
    early: "Riktor ใช้สภาพพื้นที่ให้เกิดประโยชน์",
    mid: "Krixi ใช้สกิลควบคุมเพื่อช่วยทีม",
    late: "Riktor และ Krixi ประสานงานในไฟต์",
  };
  assert.deepEqual(validateLiveDraftArgs(args, swapped), []);
});

test("requires low confidence when advantage is insufficient_data", () => {
  const args = validArgs();
  args.confidence = "high";
  assert.ok(validateLiveDraftArgs(args, context).includes("insufficient_data_requires_low_confidence"));
});

test("rejects unsupported intensity claims", () => {
  const args = validArgs();
  args.strengths = ["Omen มีความคล่องตัวสูงจากสกิลของเขา"];
  assert.ok(validateLiveDraftArgs(args, context).includes("unsupported_intensity_claim"));
});

test("rejects a combo that names only one ally", () => {
  const args = validArgs();
  args.combos = ["Omen ใช้สกิล 3 เปิดจังหวะ"];
  assert.ok(validateLiveDraftArgs(args, context).includes("combo_missing_two_our_heroes"));
});

test("rejects assigning jungle farming to a non-jungler", () => {
  const args = validArgs();
  args.game_plan.early = "Omen ฟาร์มป่าเพื่อเร่งเลเวล";
  assert.ok(validateLiveDraftArgs(args, context).includes("non_jungler_assigned_jungle_farm"));
});

test("formats the structured result into the existing Markdown response shape", () => {
  const text = formatLiveDraftArgs(validArgs());
  assert.match(text, /## สรุปดราฟต์/);
  assert.match(text, /### แผนการเล่น/);
  assert.match(text, /ต้นเกม/);
  assert.match(text, /ข้อมูลที่ยังขาด/);
});

test("rejects incomplete schema", () => {
  const args = validArgs() as Record<string, unknown>;
  delete args.data_gaps;
  assert.ok(validateLiveDraftArgs(args, context)[0].startsWith("missing_fields:"));
});
