import type { PatchBalanceRecord, PatchHeroRecord, PatchRecord } from "./patchNotesContext.ts";

export function isPatchHistoryQuestion(question: string): boolean {
  return /ย้อนหลัง|ประวัติแพต|ประวัติแพท|แพตช์?\s*\d|แพทช์?\s*\d|patch\s*\d|patch\s*history|history.*patch|compare.*patch|เปรียบเทียบ.*แพต/i.test(question);
}
export function isGuideQuestion(question: string): boolean {
  return /คู่มือ|guide|สอนเล่น|วิธีเล่น|how to play|how to use|แนวทางการเล่น/i.test(question);
}
export function isItemCounterQuestion(question: string): boolean {
  return /ไอเทม.*(แก้|เคาน์เตอร์|counter)|แก้ทาง.*ไอเทม|ฟื้นฟู|ฮีล|regen|heal|healing|anti.?heal|soul scroll/i.test(question);
}
export function buildPatchHistoryContext(patches: PatchRecord[], changes: PatchBalanceRecord[], heroes: PatchHeroRecord[], question: string): Record<string, unknown> {
  const sorted = [...patches].filter(p => p.code && p.released_at).sort((a,b)=>String(b.released_at).localeCompare(String(a.released_at)));
  const requested = question.match(/(?:patch|แพตช์|แพทช์|แพต|แพท)\s*(\d{1,2}\.\d{1,2})/i)?.[1];
  const selected = requested ? sorted.filter(p=>p.code===requested) : sorted.slice(0,5);
  if (!selected.length) return { source:"RoV LAB database", status:"unavailable", message:"ไม่พบแพตช์ที่ระบุในฐานข้อมูล" };
  const releaseMap = new Map(sorted.map(p=>[String(p.released_at).slice(0,10),p.code]));
  const heroMap = new Map(heroes.map(h=>[h.id,h.name || h.name_th || "Unknown hero"]));
  const history = selected.map(p=>{
    const rows=changes.filter(c=>(releaseMap.get(String(c.changed_at).slice(0,10)) || c.patches?.code)===p.code);
    return { patch:p.code, releasedAt:p.released_at, totalChanges:rows.length,
      changes:rows.slice(0,18).map(c=>({hero:heroMap.get(c.hero_id) || "Unknown hero",kind:c.kind,tag:c.tag,reason:c.reason,changedAt:c.changed_at,skillChanges:c.skill_changes})) };
  });
  return {source:"RoV LAB database · patches + hero_balance_changes",status:"available",history,omittedChanges:history.reduce((sum,p)=>sum+Math.max(0,Number(p.totalChanges)-((p.changes as unknown[]).length)),0)};
}
export function buildItemKnowledgeContext(rows: Array<{name?:string|null;stats?:string[]|null;passive?:string|null}>): Record<string,unknown> {
  const relevant=rows.filter(r=>r.name && (/heal|healing|regen|ฟื้นฟู|รักษา|ดูดเลือด|lifesteal|shield|โล่|เกราะ|armor|pierc|ต้านทาน|cooldown|คูลดาวน์/i.test([...(r.stats??[]),r.passive??"",r.name].join(" "))));
  const source=(relevant.length?relevant:rows.filter(r=>r.name)).sort((a,b)=>Number(/soul scroll/i.test(b.name??""))-Number(/soul scroll/i.test(a.name??"")));
  const items=source.map(r=>({name:r.name,stats:(r.stats??[]).slice(0,6),passive:(r.passive??"").slice(0,320)}));
  return {source:"RoV LAB database · items",status:items.length?"available":"no-data",items:items.slice(0,40),omittedItems:Math.max(0,items.length-40)};
}
export function buildGuideKnowledgeContext(rows: Array<{title?:string|null;excerpt?:string|null;content?:string|null;published_at?:string|null;patches?:{code:string}|{code:string}[]|null}>): Record<string,unknown> {
  const guides=rows.map(r=>({title:r.title,excerpt:r.excerpt,content:(r.content??"").slice(0,1800),publishedAt:r.published_at,patch:(Array.isArray(r.patches)?r.patches[0]:r.patches)?.code??null}));
  return {source:"RoV LAB published guides",status:guides.length?"available":"no-data",guides,omittedGuides:0};
}
