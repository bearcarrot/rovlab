import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGuideKnowledgeContext,
  buildItemKnowledgeContext,
  buildPatchHistoryContext,
  isGuideQuestion,
  isItemCounterQuestion,
  isItemNameMentioned,
  buildApprovedFeedbackContext,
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


test("detects exact English and Thai item names without counter keywords", () => {
 const rows=[{name:"Curse of Death",name_th:"คำสาปแห่งความตาย"},{name:"Mantle of Ra",name_th:"เกราะไฟ"}];
 assert.equal(isItemNameMentioned("Curse of Death คืออะไร?",rows),true);
 assert.equal(isItemNameMentioned("Mantle of Ra มีสถิติอะไร",rows),true);
 assert.equal(isItemNameMentioned("เกราะไฟทำอะไร",rows),true);
 assert.equal(isItemNameMentioned("วิเคราะห์ Taara",rows),false);
});
test("exact item-name match is prioritized over generic counter items",()=>{
 const c=buildItemKnowledgeContext([{name:"Curse of Death",stats:["พลังโจมตี +80"],passive:"ลดการฟื้นฟู"},{name:"Soul Scroll",stats:[],passive:"ลดการฟื้นฟู"}],"Curse of Death คืออะไร");
 assert.deepEqual((c.items as Array<{name:string}>).map(x=>x.name),["Curse of Death"]);
 assert.equal(c.matchedBy,"exact-catalog-name");
});
test("approved feedback retrieval only returns relevant admin corrections",()=>{
 const c=buildApprovedFeedbackContext([{question:"Curse of Death มีข้อมูลไหม",admin_note:"ยืนยันแล้วว่ามีใน DB"},{question:"Taara เล่นอย่างไร",admin_note:"ข้อมูล Taara ถูกต้อง"}],"Curse of Death คืออะไร");
 assert.equal((c.corrections as unknown[]).length,1);
});
