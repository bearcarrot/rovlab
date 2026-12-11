import assert from "node:assert/strict";
import test from "node:test";
import {
  buildApprovedFeedbackContext,
  buildGuideKnowledgeContext,
  buildItemKnowledgeContext,
  isItemNameMentioned,
  buildPatchHistoryContext,
  isGuideQuestion,
  isItemCounterQuestion,
  isItemKnowledgeQuestion,
  isPatchHistoryQuestion,
} from "../../supabase/functions/ai-coach/knowledgeContext.ts";

test("detects historical patch, guide and item-counter questions", () => {
  assert.equal(isPatchHistoryQuestion("แพตช์ 12.10 ปรับอะไรบ้าง"), true);
  assert.equal(isPatchHistoryQuestion("Patch History"), true);
  assert.equal(isPatchHistoryQuestion("Patch 12.10"), true);
  assert.equal(isGuideQuestion("มีคู่มือสอนเล่น Taara ไหม"), true);
  assert.equal(isItemCounterQuestion("Taara ฟื้นฟู HP เยอะควรออกอะไร"), true);
  assert.equal(isItemCounterQuestion("Soul Scroll ใช้แก้ใคร"), true);
  assert.equal(isItemCounterQuestion("ไอเทมตัดเลือดมีอะไรบ้าง"), true);
});

test("patch history uses English hero names and can select a requested patch", () => {
  const context = buildPatchHistoryContext(
    [{code:"12.10",released_at:"2026-12-10"},{code:"12.09",released_at:"2026-12-01"}],
    [{hero_id:"h1",kind:"nerf",tag:"ลดการฟื้นฟู",reason:"ปรับลด",skill_changes:[],changed_at:"2026-12-10",patches:{code:"12.09"}}],
    [{id:"h1",name:"Taara",name_th:"ทาร่า"}],
    "แพตช์ 12.10 ปรับอะไร"
  );
  assert.equal(context.status,"available");
  assert.equal((context.history as Array<{patch:string}>)[0].patch,"12.10");
  assert.equal(((context.history as Array<{changes:Array<{hero:string}>}>)[0].changes)[0].hero,"Taara");
});

test("item alias resolves only items that exist in the current database rows", () => {
  const context = buildItemKnowledgeContext([
    {name:"Soul Scroll",stats:["Magic Power"],passive:"ลดการฟื้นฟู HP"},
    {name:"Tome of the Reaper",stats:["Magic Power"],passive:"ลดการฟื้นฟู HP"},
    {name:"Gloves",stats:["Critical Chance"],passive:""},
  ], "ไอเทมตัดเลือดมีอะไรบ้าง");
  const items = context.items as Array<{name:string;aliases:string[]}>;
  assert.equal(context.status, "available");
  assert.deepEqual(items.map(item => item.name), ["Soul Scroll"]);
  assert.ok(items[0].aliases.includes("ตัดเลือด"));
});

test("item alias dictionary maps player shorthand to canonical English item names", () => {
  const rows = [
    {name:"Gloves",stats:["Critical Chance"],passive:""},
    {name:"Gilded Greaves",stats:["Magic Defense"],passive:""},
    {name:"Bow of Slaughter",stats:["Lifesteal"],passive:""},
  ];
  assert.equal((buildItemKnowledgeContext(rows, "ถุงมือคริ").items as Array<{name:string}>)[0].name, "Gloves");
  assert.equal((buildItemKnowledgeContext(rows, "รองเท้ากัน CC").items as Array<{name:string}>)[0].name, "Gilded Greaves");
  assert.equal((buildItemKnowledgeContext(rows, "ดูดเลือดใหญ่").items as Array<{name:string}>)[0].name, "Bow of Slaughter");
});

test("ambiguous support aliases return every matching current item, not a guessed single upgrade", () => {
  const rows = [
    {name:"Mother Earth: Rejuvenate",stats:["HP"],passive:"ฟื้นฟู"},
    {name:"Aquaflame: Rejuvenate",stats:["HP"],passive:"ฟื้นฟู"},
    {name:"Mother Earth: Magic Eye",stats:["Vision"],passive:"เปิดการมองเห็น"},
  ];
  const context = buildItemKnowledgeContext(rows, "ซัพพอร์ตมีไอเทมฮีลอะไรบ้าง");
  assert.deepEqual((context.items as Array<{name:string}>).map(item => item.name), ["Mother Earth: Rejuvenate", "Aquaflame: Rejuvenate"]);
});

test("missing alias target returns no-data instead of suggesting stale or unrelated items", () => {
  const context = buildItemKnowledgeContext([
    {name:"Gloves",stats:["Critical Chance"],passive:""},
    {name:"Soul Scroll",stats:["Magic Power"],passive:"ลดการฟื้นฟู HP"},
  ], "เกราะสะท้อน");
  assert.equal(context.status, "no-data");
  assert.deepEqual(context.items, []);
});

test("item knowledge prioritizes counter effects and keeps English item names", () => {
  const context=buildItemKnowledgeContext([
    {name:"Soul Scroll",stats:["Magic Power"],passive:"ลดการฟื้นฟู HP"},
    {name:"Boots",stats:["Movement Speed"],passive:"เพิ่มความเร็วเคลื่อนที่"}
  ]);
  const items=context.items as Array<{name:string}>;
  assert.equal(items[0].name,"Soul Scroll");
});

test("guide context includes published guide content", () => {
  const context=buildGuideKnowledgeContext([{title:"Taara Guide",excerpt:"How to play",content:"Build and rotation",published_at:"2026-12-01"}]);
  assert.equal(context.status,"available");
  assert.equal((context.guides as Array<{title:string}>)[0].title,"Taara Guide");
});


test("approved feedback retrieval matches Thai terms and excludes unapproved reports", () => {
  const result = buildApprovedFeedbackContext([
    { question: "Mantle of Ra ใช้แก้ฮีลหรือไม่", admin_note: "ตรวจสอบแล้ว: ใช้ข้อมูลจากฐานข้อมูลไอเทมปัจจุบันเท่านั้น" },
    { question: "Mantle of Ra ใช้แก้ฮีลหรือไม่", admin_note: null },
    { question: "คนละเรื่อง", admin_note: "คำแก้ไขนี้ไม่เกี่ยวข้องกับคำถามปัจจุบัน" },
  ], "Mantle of Ra แก้ฮีลได้หรือไม่");

  assert.equal(result.status, "available");
  assert.equal((result.corrections as unknown[]).length, 1);
  assert.equal((result.corrections as Array<{ verifiedCorrection?: string }>)[0].verifiedCorrection,
    "ตรวจสอบแล้ว: ใช้ข้อมูลจากฐานข้อมูลไอเทมปัจจุบันเท่านั้น");
});

test("approved feedback matches Thai wording variations without requiring identical phrases", () => {
  const result = buildApprovedFeedbackContext([
    { question: "Soul Scroll ใช้แก้ฮีลหรือไม่", admin_note: "ยืนยันจากข้อมูลไอเทมปัจจุบันว่า Soul Scroll ลดการฟื้นฟู HP" },
  ], "Soul Scroll แก้การฟื้นฟูเลือดได้ไหม");
  assert.equal(result.status, "available");
  assert.equal((result.corrections as unknown[]).length, 1);
});

test("approved feedback context is bounded to the three strongest matches", () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    question: `Florentino combo guide ${i}`,
    admin_note: `ตรวจสอบแล้ว: คำแนะนำที่ถูกต้อง ${i}`,
  }));
  const result = buildApprovedFeedbackContext(rows, "Florentino combo guide");
  assert.equal((result.corrections as unknown[]).length, 3);
});

test("approved feedback returns no-match without a relevant verified correction", () => {
  const result = buildApprovedFeedbackContext([
    { question: "Florentino combo", admin_note: "คำแก้ไขที่ผ่านการตรวจสอบแล้ว" },
    { question: "Florentino combo", admin_note: "" },
  ], "วิธีเล่น Tel'Annas");
  assert.equal(result.status, "no-match");
  assert.deepEqual(result.corrections, []);
});

test("detects direct English item-name questions without counter keywords", () => {
  assert.equal(isItemKnowledgeQuestion("Mantle of Ra ใช้ทำอะไร"), true);
  assert.equal(isItemKnowledgeQuestion("Curse of Death ดีไหม"), true);
  assert.equal(isItemKnowledgeQuestion("เสื้อคลุมแห่ง Ra ใช้ทำอะไร"), true);
  assert.equal(isItemKnowledgeQuestion("วิธีเล่น Taara"), false);
  assert.equal(isItemKnowledgeQuestion("ช่วยวิเคราะห์ดราฟต์"), false);
});

test("direct item lookup matches English and Thai catalog names", () => {
  const rows = [
    { name: "Mantle of Ra", name_th: "เสื้อคลุมแห่ง Ra", stats: ["Physical Defense"], passive: "สร้างความเสียหายเวทแก่ศัตรูใกล้เคียง" },
    { name: "Curse of Death", name_th: "คำสาปแห่งความตาย", stats: ["Attack Speed"], passive: "ลดการฟื้นฟู HP 40% เป็นเวลา 3 วินาที" },
    { name: "Soul Scroll", name_th: "คัมภีร์วิญญาณ", stats: ["Magic Power"], passive: "ลดการฟื้นฟู HP" },
  ];
  for (const [question, expected] of [
    ["Mantle of Ra ใช้ทำอะไร", "Mantle of Ra"],
    ["เสื้อคลุมแห่ง Ra ใช้ทำอะไร", "Mantle of Ra"],
    ["Curse of Death ดีไหม", "Curse of Death"],
    ["คำสาปแห่งความตาย คืออะไร", "Curse of Death"],
  ]) {
    const result = buildItemKnowledgeContext(rows, question);
    assert.equal(result.status, "available");
    assert.deepEqual((result.items as Array<{name:string}>).map(item => item.name), [expected]);
  }
});

test("unknown named item does not fall through to unrelated item effects", () => {
  const result = buildItemKnowledgeContext([
    { name: "Soul Scroll", stats: ["Magic Power"], passive: "ลดการฟื้นฟู HP" },
    { name: "Mantle of Ra", stats: ["Defense"], passive: "สร้างความเสียหาย" },
  ], "Unknown Relic ใช้ทำอะไร");
  assert.equal(result.status, "no-data");
  assert.deepEqual(result.items, []);
});

test("item name mention detection checks exact catalog names", () => {
  assert.equal(isItemNameMentioned("Mantle of Ra ใช้ทำอะไร", [{ name: "Mantle of Ra" }]), true);
  assert.equal(isItemNameMentioned("Soul Scroll ใช้แก้อะไร", [{ name: "Mantle of Ra" }]), false);
});

test("missing item data stays no-data rather than inventing item details", () => {
  const result = buildItemKnowledgeContext([], "Mantle of Ra ใช้แก้อะไร");
  assert.equal(result.status, "no-data");
  assert.deepEqual(result.items, []);
});
