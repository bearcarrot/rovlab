import type { HeroSummary } from "@/types/hero";
import { damageGap, type TeamAnalysis } from "./analyzeTeam";
import type { KitsByHero } from "./skillTags";
import { t } from "@/i18n";

// จุดที่ทีมยังขาด — ใช้เกณฑ์เดียวกับที่ recommendPicks ใช้เติมจุดอ่อน (frontline < 3, cc < 3 และดาเมจจาก damageGap)
// เพื่อให้ข้อความ "ขาดอะไร" ตรงกับเหตุผลที่ระบบแนะนำฮีโร่ตัวถัดไป
export interface TeamGap {
  key: string;
  label: string;
  detail: string;
}

const FRONTLINE_MIN = 3;
const CC_MIN = 3;

export function findTeamGaps(analysis: TeamAnalysis, team: (HeroSummary | null)[], kits?: KitsByHero): TeamGap[] {
  const picked = team.filter((h): h is HeroSummary => h !== null);
  if (picked.length === 0) return [];
  const gaps: TeamGap[] = [];

  const dmg = damageGap(analysis);
  if (dmg) {
    if (dmg.none && dmg.lacking === "physical") {
      gaps.push({ key: "physical", label: t("ดาเมจกายภาพ"), detail: t("ทีมมีแต่ดาเมจเวท ศัตรูที่ออกของกันเวทจะเล่นง่ายขึ้น") });
    } else if (dmg.none) {
      gaps.push({ key: "magic", label: t("ดาเมจเวท"), detail: t("ทีมมีแต่ดาเมจกายภาพ ศัตรูที่ออกของกันกายภาพจะเล่นง่ายขึ้น") });
    } else {
      const weak = dmg.lacking === "physical" ? t("กายภาพ") : t("เวท");
      gaps.push({ key: "skew", label: t("ดาเมจ{weak}น้อย", { weak }), detail: t("ดาเมจเอนเอียงไปอีกฝั่งมาก ลองเพิ่มฮีโร่ดาเมจ{weak}", { weak }) });
    }
  }

  if (analysis.frontline < FRONTLINE_MIN) {
    gaps.push({ key: "frontline", label: t("แนวหน้า"), detail: t("ยังไม่มีตัวรับหน้า/เปิดไฟต์พอ") });
  }
  if (analysis.cc < CC_MIN) {
    gaps.push({ key: "cc", label: "CC", detail: t("คุมฝูงชน (สตั๊น/ลอยขึ้น/ผลัก ฯลฯ) ยังน้อย ล็อกเป้าได้ยาก") });
  }

  // ฮีล/โล่ มาจากแท็กสกิลเท่านั้น: รายงานเฉพาะเมื่อทุกตัวในทีมมีข้อมูลแท็ก
  // ไม่งั้นแยกไม่ออกว่า "ไม่มี" หรือ "ยังไม่ได้นำเข้าข้อมูล" แล้วจะแจ้งผิด (recommendPicks ใช้เงื่อนไขเดียวกัน)
  const allHaveKit = picked.every((h) => kits?.[h.id]);
  if (allHaveKit && analysis.healShield === 0) {
    gaps.push({ key: "sustain", label: t("ฮีล / โล่"), detail: t("ไม่มีฮีโร่ในทีมที่สกิลมีฮีลหรือโล่") });
  }

  return gaps;
}
