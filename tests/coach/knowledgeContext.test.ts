import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGuideKnowledgeContext,
  buildItemKnowledgeContext,
  buildPatchHistoryContext,
  isGuideQuestion,
  isItemCounterQuestion,
  isPatchHistoryQuestion,
} from "../../supabase/functions/ai-coach/knowledgeContext.ts";

test("detects historical patch, guide and item-counter questions", () => {
  assert.equal(isPatchHistoryQuestion("แพตช์ 12.10 ปรับอะไรบ้าง"), true);
  assert.equal(isPatchHistoryQuestion("Patch History"), true);\n  assert.equal(isPatchHistoryQuestion("Patch 12.10"), true);
  assert.equal(isGuideQuestion("มีคู่มือสอนเล่น Taara ไหม"), true);
  assert.equal(isItemCounterQuestion("Taara ฟื้นฟู HP เยอะควรออกอะไร"), true);
  assert.equal(isItemCounterQuestion("Soul Scroll ใช้แก้ใคร"), true);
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
