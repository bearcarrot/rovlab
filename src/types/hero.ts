import type { EffectTag } from "@/lib/effectTags";

export type HeroRole = "assassin" | "fighter" | "mage" | "carry" | "support" | "tank";
export type HeroLane = "slayer" | "jungle" | "mid" | "abyssal" | "roaming";
export type HeroDifficulty = "easy" | "medium" | "hard";
// ช่วงเกมที่ฮีโร่แข็งที่สุด: ต้นเกม / กลางเกม / เลทเกม (heroes.phase แอดมินเลือกเอง)
export type HeroPhase = "early" | "mid" | "late";
export type Tier = "S+" | "S" | "A" | "B" | "C";

export interface HeroStatSnapshot {
  patch: string;
  /** วันที่ข้อมูลสถิติถูกอัปเดตจากเกม (แยกตามแรงก์) */
  gameUpdatedAt: string | null;
  rankTier: string;
  winRate: number;
  pickRate: number;
  banRate: number;
  tier: Tier;
  matches: number;
  /** อันดับก่อนนำเข้าสถิติครั้งล่าสุด (คำนวณแยก WR/PR/BR) */
  previousWinRateRank?: number | null;
  previousPickRateRank?: number | null;
  previousBanRateRank?: number | null;
  // false when no hero_stats row exists yet for this hero (e.g. before Admin
  // panel seeds it) — UI must show "N/A" instead of treating 0 as a real stat.
  hasStats: boolean;
}

export interface HeroSummary {
  id: string;
  slug: string;
  name: string;
  nameTh: string;
  // heroes.name_th — ใช้ค้นหาเท่านั้น (UI ยังแสดงชื่ออังกฤษใน nameTh) ดู lib/heroSearch.ts
  thaiName?: string;
  role: HeroRole; // ตำแหน่งหลัก (= roles[0])
  lane: HeroLane; // เลนหลัก (= lanes[0])
  roles?: HeroRole[]; // ทุกตำแหน่งที่ฮีโร่ไปได้ ใช้ heroRoles() จาก @/lib/heroPositions
  lanes?: HeroLane[]; // ทุกเลนที่ฮีโร่ไปได้ ใช้ heroLanes()
  difficulty: HeroDifficulty;
  // ช่วงเกมที่แข็งที่สุด (ไม่มี = ทีมงานยังไม่กำหนด ให้ประเมินจาก Role)
  phase?: HeroPhase;
  icon: string;
  stat: HeroStatSnapshot;
}

export interface HeroAbility {
  slot: string;
  name: string;
  description: string;
  icon?: string; // icon_url from hero_abilities (set via /admin)
  effectTags?: EffectTag[]; // จาก hero_abilities.effect_tags (กายภาพ/เวท/สตั๊น ฯลฯ)
}

export interface CounterEntry {
  heroSlug: string;
  heroNameTh?: string; // resolved directly when sourced from Supabase
  heroIcon?: string; // icon_url of that hero when sourced from Supabase
  strength: "best" | "good" | "situational";
  reason: string;
  laneTip: string;
}

export interface SynergyEntry {
  heroSlug: string;
  heroNameTh?: string;
  heroIcon?: string;
  reason: string;
}

export interface HeroDetail extends HeroSummary {
  description: string;
  strengths: string[];
  weaknesses: string[];
  abilities: HeroAbility[];
  counteredBy: CounterEntry[];
  countersAgainst: CounterEntry[];
  synergies: SynergyEntry[];
}
