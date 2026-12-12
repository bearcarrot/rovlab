import type { HeroSummary, Tier } from "@/types/hero";
import type { CounterStrength, DraftRelations } from "@/services/draft";
import { ROLE_TAGS } from "./heroTags";
import { buildMetaScorer, metaPickBonus, META_PICK_POINTS } from "./metaPriority";
import { damageSplit, heroCc, type KitsByHero } from "./skillTags";
import { favoritePickBonus } from "./favoriteBonus";
import { t as tr } from "@/i18n";

export interface TeamAnalysis {
  physicalDamage: number;
  magicDamage: number;
  frontline: number;
  cc: number;
  mobility: number;
  sustain: number;
  earlyGame: number;
  // ช่วงกลางเกม (optional เพื่อไม่ให้โค้ดที่สร้าง TeamAnalysis เองแตก)
  midGame?: number;
  lateGame: number;
  // จำนวนฮีโร่ในทีมที่ใช้ช่วงเกมที่ทีมงานกำหนด (heroes.phase) ที่เหลือประเมินจาก Role
  phaseHeroes?: number;
  // จำนวนฮีโร่ในทีมที่สกิลมีฮีลหรือโล่ (จากแท็กสกิลในเกม; 0 = ไม่มี หรือยังไม่มีข้อมูลแท็ก)
  healShield: number;
  filledSlots: number;
}

const filled = (team: (HeroSummary | null)[]) => team.filter((h): h is HeroSummary => h !== null);

// ตัวเลขส่วนใหญ่เป็นคะแนนสัมพัทธ์จาก heuristic ของ ROLE_TAGS ไม่ใช่ข้อมูลที่วัดได้จริง — UI ต้องแสดงเป็นค่าประเมินคร่าวๆ
// ยกเว้น ดาเมจกายภาพ/เวท, CC และ healShield ที่อ่านจากแท็กสกิลในเกมเมื่อส่ง kits มาและฮีโร่นั้นมีแท็ก
// ช่วงต้น/กลาง/ปลายเกม: ถ้าทีมงานกำหนดช่วงเกมของฮีโร่ไว้ (h.phase) ให้คะแนน +2 ใส่ช่วงนั้น (สเกลเดียวกับ heuristic) ไม่มีค่อยประเมินจาก Role เหมือนเดิม
export function analyzeTeam(heroes: (HeroSummary | null)[], kits?: KitsByHero): TeamAnalysis {
  const picked = filled(heroes);
  const result: TeamAnalysis = {
    physicalDamage: 0,
    magicDamage: 0,
    frontline: 0,
    cc: 0,
    mobility: 0,
    sustain: 0,
    earlyGame: 0,
    midGame: 0,
    lateGame: 0,
    phaseHeroes: 0,
    healShield: 0,
    filledSlots: picked.length,
  };
  for (const h of picked) {
    const tag = ROLE_TAGS[h.role];
    const kit = kits?.[h.id];
    const dmg = damageSplit(h.role, kit);
    result.physicalDamage += dmg.physical;
    result.magicDamage += dmg.magic;
    result.frontline += tag.frontline;
    result.cc += heroCc(h.role, kit);
    result.mobility += tag.mobility;
    result.sustain += tag.sustain;
    if (h.phase) {
      if (h.phase === "early") result.earlyGame += 2;
      if (h.phase === "mid") result.midGame = (result.midGame ?? 0) + 2;
      if (h.phase === "late") result.lateGame += 2;
      result.phaseHeroes = (result.phaseHeroes ?? 0) + 1;
    } else {
      if (tag.scaling === "early") result.earlyGame += 2;
      if (tag.scaling === "flat") result.midGame = (result.midGame ?? 0) + 2;
      if (tag.scaling === "late") result.lateGame += 2;
    }
    if (kit && (kit.heal || kit.shield)) result.healShield += 1;
  }
  return result;
}

// เกณฑ์ดาเมจที่ทีมยังขาด — ใช้ร่วมกันทั้งแผง "จุดที่ทีมขาด" (teamGaps) และตัวแนะนำ (recommendPicks)
// เพื่อให้หน้าจอบอกว่าขาดอะไร กับที่ระบบดันขึ้นมาตรงกัน
export const SKEW_RATIO = 0.2; // ดาเมจฝั่งที่น้อยกว่าต่ำกว่า 20% ของทั้งหมด = เอนเอียง
export const SKEW_MIN_HEROES = 3; // ฮีโร่น้อยกว่านี้ยังไม่ตัดสินว่าเอนเอียง (ยังเลือกไม่ครบ)

export interface DamageGap {
  lacking: "physical" | "magic"; // ฝั่งดาเมจที่ทีมยังขาด
  none: boolean; // true = ไม่มีเลย / false = มีแต่น้อยมาก (เอนเอียง)
}

export function damageGap(a: TeamAnalysis): DamageGap | null {
  const total = a.physicalDamage + a.magicDamage;
  if (total <= 0) return null;
  if (a.physicalDamage === 0) return { lacking: "physical", none: true };
  if (a.magicDamage === 0) return { lacking: "magic", none: true };
  if (a.filledSlots >= SKEW_MIN_HEROES && Math.min(a.physicalDamage, a.magicDamage) / total < SKEW_RATIO) {
    return { lacking: a.physicalDamage < a.magicDamage ? "physical" : "magic", none: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Recommendation
// ---------------------------------------------------------------------------

export type RecommendTag = "firstPick" | "counter" | "synergy";
export type RiskLabel = "ต่ำ" | "กลาง" | "สูง";
// firstPick   = ทั้งสองทีมยังว่าง → ประเมินแบบ blind จากสถิติแพตช์ + ความเสี่ยงโดนเคาน์เตอร์
// counter     = มีศัตรูอย่างน้อย 1 ตัว → เพิ่มคะแนนตัวชนะทาง/หักตัวที่โดนเคาน์เตอร์
// composition = มีแต่ทีมเรา → เติมจุดที่ขาด + คอมโบ
export type DraftMode = "firstPick" | "counter" | "composition";

// รายละเอียดกลไกจากข้อมูลที่แอดมินกรอกไว้ (ใช้ส่งให้ Coach AI อธิบายต่อ)
export interface ComboDetail {
  partner: string;
  reason: string; // ว่างได้ถ้าแอดมินยังไม่ได้กรอก
}
export interface CounterDetail {
  enemy: string;
  direction: "wins" | "loses"; // wins = ฮีโร่นี้ชนะทางศัตรูตัวนี้, loses = ศัตรูตัวนี้ชนะทางฮีโร่
  strength: CounterStrength; // ระดับดาวชนะทาง 3/2/1 (best/good/situational) ใช้ตรงกับ MATCHUP_STARS
  level: string;
  reason: string;
  laneTip: string;
}

export interface Recommendation {
  hero: HeroSummary;
  score: number;
  stars: number;
  reasons: string[]; // หัวข้อสั้นๆ ว่าทำไมแนะนำ
  explain: string[]; // คำอธิบายกลไกคอมโบ/ชนะทาง จากข้อมูลในระบบ (ว่างถ้าไม่มี)
  warnings: string[];
  tags: RecommendTag[];
  risk: RiskLabel;
  details: { combos: ComboDetail[]; counters: CounterDetail[] };
  // คะแนนความเป็นที่ต้องการในเมตา (Ban/Pick Rate) ที่รวมอยู่ใน score แล้ว 0..META_PICK_POINTS — ตัวแบนของ AI หักออกเพื่อไม่ให้นับซ้ำ
  metaBonus?: number;
}

export function getDraftMode(myTeam: (HeroSummary | null)[], enemyTeam: (HeroSummary | null)[]): DraftMode {
  const mine = filled(myTeam).length;
  const enemy = filled(enemyTeam).length;
  if (mine === 0 && enemy === 0) return "firstPick";
  if (enemy > 0) return "counter";
  return "composition";
}

// น้ำหนักคะแนน (ปรับตรงนี้ที่เดียว) — เป็นการประเมินเบื้องต้น ไม่ใช่สถิติที่วัดได้จริง
const COUNTER_POINTS: Record<CounterStrength, number> = { best: 3, good: 2, situational: 1 };
const COUNTER_CAP = 5; // เพดานคะแนนชนะทางรวมทุกตัวศัตรู (ใช้กับคะแนนที่โดนเคาน์เตอร์ด้วย เพื่อให้สมมาตร)
const EXPOSURE_WEIGHT: Record<CounterStrength, number> = { best: 1, good: 0.6, situational: 0.3 };
const EXPOSURE_PENALTY_PER_POINT = 0.5;
const EXPOSURE_PENALTY_CAP = 1.5;
// Future Counter Risk นอกโหมด First Pick: นับเฉพาะตัวที่ศัตรูยัง "เลือกได้จริง" (opponentPool) และเบากว่าตอน First Pick
// เพราะยังไม่แน่ว่าศัตรูจะเลือกตัวนั้น; ไม่ซ้ำกับการหักจากศัตรูที่เลือกไปแล้ว (ตัวพวกนั้นไม่อยู่ใน opponentPool)
const FUTURE_PENALTY_PER_POINT = 0.3;
const FUTURE_PENALTY_CAP = 1;
const SYNERGY_POINTS = 1.5;
const HEAL_SHIELD_POINTS = 1.5; // ทีมยังไม่มีฮีล/โล่ แล้วฮีโร่นี้มีในสกิล
const TIER_POINTS: Record<Tier, number> = { "S+": 2.5, S: 2, A: 1, B: 0.5, C: 0 };
const MIN_MATCHES = 100; // ต่ำกว่านี้ถือว่า Win Rate ยังไม่น่าเชื่อถือ (ใช้กับคะแนน Win Rate เท่านั้น ไม่ใช้กับ Tier ซึ่งแอดมินจัดเอง)
const META_REASON_AT = 0.6; // โชว์เหตุผล "เมตาสูง" เมื่อโบนัสถึง 60% ของเพดาน META_PICK_POINTS
const LEVEL_TH: Record<CounterStrength, string> = { best: "ดีที่สุด", good: "ดี", situational: "บางสถานการณ์" };
const DEFAULT_LIMIT = 5;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

interface CounterInfo {
  strength: CounterStrength;
  reason: string;
  laneTip: string;
}

function buildRelationIndex(rel?: DraftRelations) {
  // key: `${ฮีโร่ที่โดนเคาน์เตอร์}>${ฮีโร่ที่ชนะทาง}`
  const counterOf = new Map<string, CounterInfo>();
  // ฮีโร่ที่โดนเคาน์เตอร์ → ผลรวมน้ำหนักตัวที่ชนะทางมัน (ยิ่งสูง ยิ่งโดนแก้ง่าย)
  const exposure = new Map<string, number>();
  // ฮีโร่ที่โดนเคาน์เตอร์ → รายการตัวที่ชนะทางมัน (ใช้คำนวณ Future Counter Risk จากพูลที่ศัตรูยังเลือกได้)
  const countersOf = new Map<string, { counterId: string; strength: CounterStrength }[]>();
  for (const c of rel?.counters ?? []) {
    counterOf.set(`${c.victimId}>${c.counterId}`, { strength: c.strength, reason: c.reason, laneTip: c.laneTip });
    exposure.set(c.victimId, (exposure.get(c.victimId) ?? 0) + (EXPOSURE_WEIGHT[c.strength] ?? 0));
    const list = countersOf.get(c.victimId);
    if (list) list.push({ counterId: c.counterId, strength: c.strength });
    else countersOf.set(c.victimId, [{ counterId: c.counterId, strength: c.strength }]);
  }
  // คอมโบตีความเป็นสองทาง: key `a|b` และ `b|a` → ข้อความอธิบาย (ถ้ามีหลายแถว เก็บอันที่มีข้อความ)
  const synergy = new Map<string, string>();
  const setSynergy = (key: string, reason: string) => {
    if (!synergy.has(key) || (!synergy.get(key) && reason)) synergy.set(key, reason);
  };
  for (const s of rel?.synergies ?? []) {
    setSynergy(`${s.heroId}|${s.partnerId}`, s.reason);
    setSynergy(`${s.partnerId}|${s.heroId}`, s.reason);
  }
  return { counterOf, exposure, countersOf, synergy };
}

type RelationIndex = ReturnType<typeof buildRelationIndex>;

// สร้าง index ครั้งเดียวต่อ object ของ relations (หน้า Draft ถือ object เดิมจน useMemo สร้างใหม่) — ก่อนหน้านี้สร้างใหม่ทุกครั้งที่เรียก
// ข้อสมมติ: relations เป็น immutable หลังสร้าง (แก้ array ในที่เดิมแล้วเรียกซ้ำจะได้ index เก่า)
const relationIndexCache = new WeakMap<DraftRelations, RelationIndex>();
let emptyRelationIndex: RelationIndex | null = null;

export function indexRelations(rel?: DraftRelations): RelationIndex {
  if (!rel) {
    if (!emptyRelationIndex) emptyRelationIndex = buildRelationIndex();
    return emptyRelationIndex;
  }
  let idx = relationIndexCache.get(rel);
  if (!idx) {
    idx = buildRelationIndex(rel);
    relationIndexCache.set(rel, idx);
  }
  return idx;
}

// ctx.limit: จำนวนที่คืนสูงสุด (ค่าเริ่มต้น 5) — ส่งค่ามากๆ เพื่อเอารายการทั้งหมดไปกรองตามแท็ก (คอมโบ/ชนะทาง)
// ctx.kits: ความสามารถจากแท็กสกิลในเกม (ดาเมจกายภาพ/เวท, CC, ฮีล/โล่/บัฟ) — ไม่ส่ง = ใช้เฉพาะบทบาทเหมือนเดิม
// ctx.opponentPool: ฮีโร่ที่ทีมตรงข้ามยังเลือกได้ตามกฎจริง — ส่งมา = ประเมินความเสี่ยงโดนเคาน์เตอร์ในอนาคตจากพูลนี้
// (ไม่ส่ง = พฤติกรรมเดิมทุกอย่าง)
export function recommendPicks(
  currentTeam: (HeroSummary | null)[],
  pool: HeroSummary[],
  ctx: {
    enemyTeam?: (HeroSummary | null)[];
    relations?: DraftRelations;
    kits?: KitsByHero;
    limit?: number;
    opponentPool?: HeroSummary[];
    /** User-marked comfort heroes; loaded once through the shared favorites store. */
    favoriteSlugs?: ReadonlySet<string>;
  } = {}
): Recommendation[] {
  const enemyTeam = ctx.enemyTeam ?? [];
  const mine = filled(currentTeam);
  const enemies = filled(enemyTeam);
  // ฮีโร่ซ้ำกันข้ามทีมไม่ได้ จึงตัดตัวที่ฝั่งศัตรูเลือกไปแล้วออกด้วย
  const taken = new Set([...mine, ...enemies].map((h) => h.slug));
  const mode = getDraftMode(currentTeam, enemyTeam);
  const analysis = analyzeTeam(currentTeam, ctx.kits);
  const rel = indexRelations(ctx.relations);
  // ทีมเรายังว่างแต่เห็นศัตรูแล้ว: ลดน้ำหนักการเติมจุดที่ขาด ให้ตัวชนะทางเด่นกว่า
  const compScale = mine.length === 0 ? 0.5 : 1;
  // ฮีล/โล่มาจากแท็กสกิลเท่านั้น: จะบอกว่า "ทีมยังไม่มี" ได้ก็ต่อเมื่อทุกตัวในทีมมีแท็กแล้ว
  // (ไม่งั้น 0 หมายถึง "ยังไม่รู้" ไม่ใช่ "ไม่มี") — เกณฑ์เดียวกับแผงจุดทีมขาด
  const teamKitsComplete = mine.length > 0 && mine.every((t) => !!ctx.kits?.[t.id]);
  const dmgGap = damageGap(analysis);
  // Future Counter Risk: id ของตัวที่ศัตรูยังเลือกได้จริง (ตัดตัวที่ถูกเลือกไปแล้วออก) — null = ไม่ได้ส่งพูลมา
  const oppIds = ctx.opponentPool ? new Set(ctx.opponentPool.filter((h) => !taken.has(h.slug)).map((h) => h.id)) : null;
  // ศัตรูเหลือกี่ตัวที่ยังต้องเลือก: ครบ 5 แล้ว = ไม่มีความเสี่ยงในอนาคต, เหลือ 1 = ครึ่งหนึ่ง
  const oppLeftScale = Math.min(1, Math.max(0, 5 - enemies.length) / 2);
  const futureExposure = (h: HeroSummary): number | null => {
    if (!oppIds) return null;
    let w = 0;
    for (const c of rel.countersOf.get(h.id) ?? []) if (oppIds.has(c.counterId)) w += EXPOSURE_WEIGHT[c.strength] ?? 0;
    return w;
  };

  // ผู้ที่เลือกได้จริง (ตัวที่ถูกแบน/เลือกไปแล้วไม่อยู่ในพูล จึงไม่มีทางได้โบนัสเมตา) — normalize Ban/Pick Rate เทียบกันในพูลนี้ครั้งเดียวต่อการเรียก
  const candidates = pool.filter((h) => !taken.has(h.slug));
  const metaOf = buildMetaScorer(candidates.filter((h) => h.stat.hasStats).map((h) => h.stat));

  const scored = candidates
    .map((h): Recommendation => {
      const tag = ROLE_TAGS[h.role];
      const kitH = ctx.kits?.[h.id];
      const dmgH = damageSplit(h.role, kitH);
      const reasons: string[] = [];
      const explain: string[] = [];
      const warnings: string[] = [];
      const tags: RecommendTag[] = [];
      const combos: ComboDetail[] = [];
      const counters: CounterDetail[] = [];
      let score = 0;

      // 1) ชนะทางศัตรูที่เลือกแล้ว
      let counterScore = 0;
      for (const e of enemies) {
        const info = rel.counterOf.get(`${e.id}>${h.id}`);
        if (!info) continue;
        counterScore += COUNTER_POINTS[info.strength];
        reasons.push(tr("ชนะทาง {nameTh} (ระดับ{v})", { nameTh: e.nameTh, v: tr(LEVEL_TH[info.strength]) }));
        counters.push({ enemy: e.nameTh, direction: "wins", strength: info.strength, level: tr(LEVEL_TH[info.strength]), reason: info.reason, laneTip: info.laneTip });
        if (info.reason) explain.push(tr("{nameTh} ชนะทาง {nameTh2}: {reason}", { nameTh: h.nameTh, nameTh2: e.nameTh, reason: info.reason }));
        if (info.laneTip) explain.push(tr("ทิปเลนสู้ {nameTh}: {laneTip}", { nameTh: e.nameTh, laneTip: info.laneTip }));
      }
      if (counterScore > 0) {
        score += Math.min(counterScore, COUNTER_CAP);
        tags.push("counter");
      }

      // 2) โดนศัตรูที่เลือกแล้วชนะทาง → หักคะแนนและเตือน (เพดานเดียวกับข้อ 1 เพื่อให้ได้เปรียบ/เสียเปรียบสมมาตรกัน)
      let exposureScore = 0;
      for (const e of enemies) {
        const info = rel.counterOf.get(`${h.id}>${e.id}`);
        if (!info) continue;
        exposureScore += COUNTER_POINTS[info.strength];
        warnings.push(tr("{nameTh} ชนะทางตัวนี้ (ระดับ{v}){v2}", { nameTh: e.nameTh, v: tr(LEVEL_TH[info.strength]), v2: info.reason ? `: ${info.reason}` : "" }));
        counters.push({ enemy: e.nameTh, direction: "loses", strength: info.strength, level: tr(LEVEL_TH[info.strength]), reason: info.reason, laneTip: info.laneTip });
      }
      score -= Math.min(exposureScore, COUNTER_CAP);

      // 2b) Future Counter Risk (ไม่ใช่โหมด First Pick — โหมดนั้นมีการหักแบบ blind ของตัวเองในข้อ 5)
      if (mode !== "firstPick" && oppLeftScale > 0) {
        const fw = futureExposure(h);
        if (fw !== null && fw > 0) {
          const penalty = Math.min(FUTURE_PENALTY_CAP, fw * FUTURE_PENALTY_PER_POINT) * oppLeftScale;
          score -= penalty;
          if (penalty >= 0.5) warnings.push(tr("ศัตรูยังเลือกตัวที่ชนะทางตัวนี้ได้อีก"));
        }
      }

      // 3) คอมโบกับเพื่อนร่วมทีม
      for (const t of mine) {
        const key = `${h.id}|${t.id}`;
        if (!rel.synergy.has(key)) continue;
        const reason = rel.synergy.get(key) ?? "";
        score += SYNERGY_POINTS;
        reasons.push(tr("คอมโบกับ {nameTh}", { nameTh: t.nameTh }));
        combos.push({ partner: t.nameTh, reason });
        if (reason) explain.push(`${h.nameTh} + ${t.nameTh}: ${reason}`);
        if (!tags.includes("synergy")) tags.push("synergy");
      }

      // 4) เติมจุดที่ทีมขาด (ข้ามตอน First Pick เพราะทีมยังว่าง ทุกตัวจะได้คะแนนเท่ากันหมด)
      if (mode !== "firstPick") {
        if (analysis.frontline < 3 && tag.frontline >= 2) {
          reasons.push(
            mine.length === 0 ? tr("ฮีโร่นี้เป็นสายแนวหน้า ช่วยเปิด/รับหน้าไฟต์ได้") : tr("ทีมยังขาดแนวหน้า ฮีโร่นี้ช่วยเปิด/รับหน้าไฟต์ได้")
          );
          score += 2 * compScale;
        }
        if (analysis.cc < 3 && heroCc(h.role, kitH) >= 2) {
          reasons.push(
            mine.length === 0 ? tr("ฮีโร่นี้มี CC ช่วยล็อกเป้าได้") : tr("ทีมมี CC น้อย ฮีโร่นี้เพิ่มการล็อกเป้าได้")
          );
          score += 2 * compScale;
        }
        // ฮีล/โล่ จากแท็กสกิลในเกม: นับเฉพาะตอนทีมเรามีคนแล้ว และทุกคนในทีมมีแท็กครบ (ไม่งั้น 0 อาจแค่ "ยังไม่มีข้อมูล") และทีมยังไม่มีใครมีฮีล/โล่เลย
        if (kitH && teamKitsComplete && analysis.healShield === 0 && (kitH.heal || kitH.shield)) {
          const what = kitH.heal && kitH.shield ? tr("ฮีลและโล่") : kitH.heal ? tr("ฮีล") : tr("โล่");
          reasons.push(tr("ทีมยังไม่มีฮีล/โล่ สกิลของฮีโร่นี้มี{what}", { what }));
          score += HEAL_SHIELD_POINTS * compScale;
        }
        // ดาเมจทีมเอนเอียง — ใช้เกณฑ์เดียวกับแผงจุดทีมขาด (damageGap) ทั้งกรณีไม่มีเลยและมีน้อยมาก
        if (dmgGap) {
          const fills = dmgGap.lacking === "magic" ? dmgH.magic : dmgH.physical;
          if (fills >= 1) {
            const lackTh = dmgGap.lacking === "magic" ? tr("เวท") : tr("กายภาพ");
            const otherTh = dmgGap.lacking === "magic" ? tr("กายภาพ") : tr("เวท");
            reasons.push(
              dmgGap.none
                ? tr("ทีมมีแต่ดาเมจ{otherTh} ฮีโร่นี้ช่วยให้เจาะเกราะ{lackTh}ได้", { otherTh, lackTh })
                : tr("ดาเมจ{lackTh}ของทีมยังน้อย ฮีโร่นี้ช่วยเพิ่มดาเมจ{lackTh2}ได้", { lackTh, lackTh2: lackTh })
            );
            score += 1.5;
          }
        }
      }

      // 5) สถิติแพตช์
      const stat = h.stat;
      // จำนวนแมตช์กั้นเฉพาะ Win Rate (Tier แอดมินจัดเองจึงไม่ผูกกับจำนวนแมตช์); matches = 0 หมายถึงไม่ทราบจำนวน ถือว่าใช้ได้
      const reliable = stat.hasStats && (stat.matches === 0 || stat.matches >= MIN_MATCHES);
      if (mode === "firstPick") {
        tags.push("firstPick");
        if (stat.hasStats) {
          // อัตราแบนไม่ถูกนำมาคิด: ตอนเลือกตัว ช่วงแบนจบแล้ว ตัวที่ถูกแบนไม่อยู่ในพูล
          reasons.push(tr("First Pick: Tier {tier} · Win Rate {winRate}% (แพตช์ {patch})", { tier: stat.tier, winRate: stat.winRate.toFixed(1), patch: stat.patch }));
          score += TIER_POINTS[stat.tier];
          if (reliable) {
            if (stat.winRate > 0) score += clamp((stat.winRate - 50) * 0.5, -1, 1.5);
          } else {
            reasons.push(tr("ตัวอย่างแมตช์ยังน้อย ({matches}) จึงยังไม่นับ Win Rate", { matches: stat.matches }));
          }
        } else {
          reasons.push(tr("ยังไม่มีสถิติแพตช์นี้ ประเมินจากบทบาทเท่านั้น"));
          score += 0.5;
        }
        // ยังไม่เห็นทีมศัตรู → ตัวที่โดนแก้ง่ายเสี่ยงกว่า (ถ้าส่ง opponentPool มา นับเฉพาะตัวที่ศัตรูเลือกได้จริง)
        const exposure = futureExposure(h) ?? rel.exposure.get(h.id) ?? 0;
        const penalty = Math.min(EXPOSURE_PENALTY_CAP, exposure * EXPOSURE_PENALTY_PER_POINT);
        score -= penalty;
        if (penalty >= 1) warnings.push(tr("โดนเคาน์เตอร์ได้ง่าย เสี่ยงถ้าเลือกก่อนเห็นทีมศัตรู"));
      } else if (stat.tier === "S" || stat.tier === "S+") {
        reasons.push(tr("อยู่ใน Tier {tier} ของแพตช์นี้ Win Rate {winRate}%", { tier: stat.tier, winRate: stat.winRate.toFixed(1) }));
        score += 1;
      }

      if (reasons.length === 0) {
        reasons.push(tr("เติมความหลากหลายให้คอมโพสิชันโดยรวม"));
        score += 0.5;
      }

      // 6) ความเป็นที่ต้องการในเมตา: ตัวที่หลุดแบนมาและ Ban/Pick Rate สูง = โอกาสแย่งก่อนศัตรู (ตัวที่ถูกแบนไม่อยู่ในพูลจึงไม่ได้โบนัสนี้)
      // นับเฉพาะ Ban/Pick Rate เทียบกันในพูล — Tier/Win Rate ถูกให้คะแนนในข้อ 5 แล้ว ไม่นับซ้ำ; เพดาน META_PICK_POINTS น้อยกว่าชนะทาง (สูงสุด 5)
      // เพิ่มหลังเช็ค reasons ว่างด้านบน เพื่อไม่เปลี่ยนเงื่อนไขข้อความ/คะแนนสำรองเดิม
      const metaBonus = stat.hasStats ? metaPickBonus(metaOf(stat)) : 0;
      if (metaBonus > 0) {
        score += metaBonus;
        if (metaBonus >= META_PICK_POINTS * META_REASON_AT) {
          reasons.push(tr("เมตาสูง: ถูกแบน/ถูกเลือกบ่อยในแพตช์นี้ (แบน {banRate}% · เลือก {pickRate}%)", { banRate: stat.banRate.toFixed(1), pickRate: stat.pickRate.toFixed(1) }));
        }
      }

      // Favorite is a small, separate comfort signal. It never changes patch WR/PR or meta calculations.
      const favoriteBonus = favoritePickBonus(ctx.favoriteSlugs?.has(h.slug) === true);
      if (favoriteBonus > 0) {
        score += favoriteBonus;
        reasons.push(tr("ฮีโร่ที่คุณชื่นชอบ"));
      }

      const stars = clamp(Math.round(score * 0.75), 1, 5);
      const risk: RiskLabel = h.difficulty === "hard" ? "สูง" : h.difficulty === "medium" ? "กลาง" : "ต่ำ"; // i18n-ignore: typed data value (RiskLabel), shown through DIFFICULTY_LABEL
      return { hero: h, score, stars, reasons, explain, warnings, tags, risk, details: { combos, counters }, metaBonus };
    });

  return scored
    .sort((a, b) => b.score - a.score || b.hero.stat.winRate - a.hero.stat.winRate)
    .slice(0, ctx.limit ?? DEFAULT_LIMIT);
}

// สรุปความสัมพันธ์ที่ "เกิดขึ้นแล้ว" ในดราฟต์ปัจจุบัน (คอมโบในทีมเรา + เคาน์เตอร์ข้ามทีม)
// ใช้เป็น context ให้ Coach AI ตอบเรื่องกลไกได้ เพราะ AI อ้างอิงจากข้อมูลที่ส่งไปเท่านั้น
export function describeDraft(
  myTeam: (HeroSummary | null)[],
  enemyTeam: (HeroSummary | null)[],
  relations?: DraftRelations
) {
  const mine = filled(myTeam);
  const enemies = filled(enemyTeam);
  const rel = indexRelations(relations);

  const teamCombos: { heroes: [string, string]; reason: string }[] = [];
  for (let i = 0; i < mine.length; i++) {
    for (let j = i + 1; j < mine.length; j++) {
      const key = `${mine[i].id}|${mine[j].id}`;
      if (rel.synergy.has(key)) {
        teamCombos.push({ heroes: [mine[i].nameTh, mine[j].nameTh], reason: rel.synergy.get(key) ?? "" });
      }
    }
  }

  const matchups: { winner: string; loser: string; level: string; reason: string; laneTip: string }[] = [];
  for (const m of mine) {
    for (const e of enemies) {
      const mineWins = rel.counterOf.get(`${e.id}>${m.id}`); // ศัตรูเป็นฝ่ายโดน, ฮีโร่เราชนะทาง
      if (mineWins) {
        matchups.push({ winner: m.nameTh, loser: e.nameTh, level: tr(LEVEL_TH[mineWins.strength]), reason: mineWins.reason, laneTip: mineWins.laneTip });
      }
      const enemyWins = rel.counterOf.get(`${m.id}>${e.id}`);
      if (enemyWins) {
        matchups.push({ winner: e.nameTh, loser: m.nameTh, level: tr(LEVEL_TH[enemyWins.strength]), reason: enemyWins.reason, laneTip: enemyWins.laneTip });
      }
    }
  }

  return { teamCombos, matchups };
}
