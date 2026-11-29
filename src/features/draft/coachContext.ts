import type { HeroSummary } from "@/types/hero";
import type { AbilitiesByHero } from "@/services/abilities";
import { analyzeTeam, type Recommendation } from "./analyzeTeam";
import { coachSkillSlotLabel } from "@/features/heroes/coachSkills";

// Edge function ai-coach ตัด context ที่ 8000 ตัวอักษร (JSON.stringify(...).slice(0, 8000))
// ถ้าเกิน JSON จะขาดกลางทาง AI อ่านไม่ออก จึงเผื่อไว้ที่ 7200 แล้วค่อยๆ ย่อข้อความสกิลจนพอดี
const BUDGET = 7200;
const TEXT_STEPS = [320, 220, 150, 100, 60, 0];
// จำนวน matchup สูงสุดที่ส่งให้ AI (ศัตรู 5 × เรา 5 อาจได้ถึง 50 แถว) — เหลือไว้เท่านี้พอให้ AI อธิบายกลไกหลักได้
const MATCHUP_LIMIT = 12;

// บอก AI ตรงๆ ว่าข้อมูลส่วนไหนเชื่อได้แค่ไหน (ดู system prompt ใน ai-coach ด้วย)
const DATA_NOTE =
  "stat เป็น null = ยังไม่มีสถิติจริง ห้ามอ้าง Tier/Win Rate; " + // i18n-ignore: note for the AI, never shown
  "teamProfile และ reasons ที่พูดถึงแนวหน้า/CC/ดาเมจ เป็นการประเมินคร่าวๆ ตามบทบาท (heuristic) ไม่ใช่ข้อมูลยืนยัน; " + // i18n-ignore: note for the AI, never shown
  "skills[].tags (เช่น ฮีล/โล่/บัฟ) เป็นแท็กชนิดสกิลที่เกมระบุไว้จริง"; // i18n-ignore: note for the AI, never shown

const squash = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= n ? t : `${t.slice(0, Math.max(0, n - 1))}…`;
};

// สถิติจริงเท่านั้น: ฮีโร่ที่ไม่มีสถิติจะมีค่าเริ่มต้น (Tier C / 0%) ซึ่งเป็นค่าสมมติ ห้ามส่งให้ AI
function statOf(hero: HeroSummary) {
  const s = hero.stat;
  if (!s.hasStats) return null;
  return { tier: s.tier, winRate: s.winRate, patch: s.patch };
}

// ภาพรวมทีมแบบหยาบ (จาก ROLE_TAGS) — null ถ้าทีมยังว่าง
function teamProfile(team: HeroSummary[]) {
  if (team.length === 0) return null;
  const a = analyzeTeam(team);
  const damage =
    a.physicalDamage >= a.magicDamage * 2 ? "physical" : a.magicDamage >= a.physicalDamage * 2 ? "magic" : "mixed";
  return { heroes: team.length, damage, frontline: a.frontline, cc: a.cc };
}

function skillsOf(skills: AbilitiesByHero, hero: HeroSummary, n: number) {
  return (skills[hero.id] ?? []).filter((a) => a.name.trim() !== "").map((a) => ({
    slot: a.slot,
    slotLabel: coachSkillSlotLabel(a.slot),
    name: a.name,
    // แท็กชนิดสกิลจากเกม (ฮีล/โล่/บัฟ ...) ส่งเฉพาะสกิลที่มีแท็ก เพื่อไม่กินงบตัวอักษร
    ...(a.effectTags.length > 0 ? { tags: a.effectTags } : {}),
    text: n > 0 ? squash(a.description, n) : "",
  }));
}

function heroBlock(skills: AbilitiesByHero, hero: HeroSummary, n: number) {
  const list = skillsOf(skills, hero, n);
  return {
    name: hero.nameTh,
    role: hero.role,
    lane: hero.lane ?? null,
    lanes: hero.lanes ?? (hero.lane ? [hero.lane] : []),
    phase: hero.phase ?? null,
    skillsAvailable: list.length > 0,
    skills: list,
  };
}

// ข้อความที่แอดมินกรอก (reason / laneTip) ไม่จำกัดความยาว → ย่อตามขั้นเดียวกับข้อความสกิล (ครึ่งหนึ่งของ n) และจำกัดจำนวน matchup
// ไม่งั้น base ที่ส่งเข้ามาอาจทำให้ context เกินงบแม้ย่อสกิลจนเหลือ 0 แล้ว
const clip = (v: unknown, n: number) => (typeof v === "string" ? (n > 0 ? squash(v, n) : "") : v);

function compactRelations(base: Record<string, unknown>, n: number): Record<string, unknown> {
  const t = Math.round(n / 2);
  const out: Record<string, unknown> = { ...base };
  if (Array.isArray(base.matchups)) {
    out.matchups = base.matchups.slice(0, MATCHUP_LIMIT).map((m) => {
      const r = m as Record<string, unknown>;
      return { ...r, reason: clip(r.reason, t), laneTip: clip(r.laneTip, t) };
    });
  }
  if (Array.isArray(base.teamCombos)) {
    out.teamCombos = base.teamCombos.map((c) => {
      const r = c as Record<string, unknown>;
      return { ...r, reason: clip(r.reason, t) };
    });
  }
  return out;
}

// สร้าง context โดยย่อข้อความสกิลทีละขั้นจนขนาดไม่เกิน BUDGET (ชื่อสกิลยังอยู่ครบเสมอ)
function fit<T>(build: (n: number) => T): T {
  for (const n of TEXT_STEPS) {
    const v = build(n);
    if (JSON.stringify(v).length <= BUDGET) return v;
  }
  return build(0);
}

const uniq = (list: HeroSummary[]) => [...new Map(list.map((h) => [h.id, h])).values()];

/**
 * context สำหรับปุ่ม "ถาม Coach AI" บนการ์ดแนะนำ
 * ใส่สกิลของ: ฮีโร่ที่แนะนำ + คู่คอมโบ + ศัตรูที่เกี่ยวข้อง (ชนะทาง/โดนชนะทาง)
 * ถ้ายังไม่มีข้อมูลความสัมพันธ์เลย จะใส่สกิลของศัตรูทั้งหมดที่เลือกไว้แทน เพื่อให้ AI วิเคราะห์จากสกิลได้
 */
export function buildPickContext(
  rec: Recommendation,
  opts: { mine: HeroSummary[]; enemies: HeroSummary[]; skills: AbilitiesByHero }
) {
  const { mine, enemies, skills } = opts;
  const partners = rec.details.combos
    .map((c) => mine.find((h) => h.nameTh === c.partner))
    .filter((h): h is HeroSummary => !!h);
  const related = rec.details.counters
    .map((c) => enemies.find((h) => h.nameTh === c.enemy))
    .filter((h): h is HeroSummary => !!h);
  const heroes = uniq([rec.hero, ...partners, ...related, ...(related.length === 0 ? enemies : [])]);

  return fit((n) => ({
    hero: rec.hero.nameTh,
    role: rec.hero.role,
    stat: statOf(rec.hero), // null = ไม่มีสถิติจริง
    risk: rec.risk,
    reasons: rec.reasons,
    warnings: rec.warnings,
    combos: rec.details.combos, // [{ partner, reason }]
    counters: rec.details.counters, // [{ enemy, direction, level, reason, laneTip }]
    team: { mine: mine.map((h) => h.nameTh), enemy: enemies.map((h) => h.nameTh) },
    teamProfile: { mine: teamProfile(mine), enemy: teamProfile(enemies) },
    dataNote: DATA_NOTE,
    heroes: heroes.map((h) => heroBlock(skills, h, n)), // สกิลจริงจากฐานข้อมูล
  }));
}

/** context สำหรับปุ่ม "ประเมินดราฟต์": สกิลของทุกตัวที่เลือกไว้ (ทั้งสองทีม) + คอมโบ/matchup ที่มีในระบบ */
export function buildDraftContext(
  base: Record<string, unknown>,
  opts: { mine: HeroSummary[]; enemies: HeroSummary[]; skills: AbilitiesByHero }
) {
  const { mine, enemies, skills } = opts;
  return fit((n) => ({
    ...compactRelations(base, n),
    teamProfile: { mine: teamProfile(mine), enemy: teamProfile(enemies) },
    dataNote: DATA_NOTE,
    heroes: [...mine, ...enemies].map((h) => ({ team: mine.includes(h) ? "mine" : "enemy", ...heroBlock(skills, h, n) })),
  }));
}
