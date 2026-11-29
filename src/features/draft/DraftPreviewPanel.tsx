import { TeamAnalysisPanel } from "@/features/draft/TeamAnalysisPanel";
import type { TeamAnalysis } from "@/features/draft/analyzeTeam";
import { t } from "@/i18n";

// ค่าตัวอย่างสำหรับภาพ Preview เท่านั้น — ใช้ TeamMeters ตัวเดียวกับหน้า Draft Assistant
// เพื่อให้รายการมิเตอร์และรูปแบบการแสดงผลตรงกัน โดยไม่ต้องยิง request เพิ่ม
const PREVIEW_ANALYSIS: TeamAnalysis = {
  physicalDamage: 6,
  magicDamage: 4,
  frontline: 6,
  cc: 5,
  mobility: 7,
  sustain: 4,
  earlyGame: 4,
  midGame: 6,
  lateGame: 8,
  phaseHeroes: 3,
  healShield: 1,
  filledSlots: 5,
};

// ภาพประกอบแบบ static (ไม่มี request) ใช้เป็นค่าเริ่มต้นและเป็น fallback เมื่อยังไม่มีดราฟต์ชุมชนที่มียอดถูกใจ
// แสดง TeamMeters ชุดเดียวกับ Draft Assistant แทนการทำ Progress bars คนละชุด
export function DraftPreviewPanel() {
  return (
    <div
      aria-hidden="true"
      className="min-h-[208px] rounded-card border border-border bg-bg-surface p-4"
    >
      <TeamAnalysisPanel analysis={PREVIEW_ANALYSIS} showGaps={false} />
      <p className="pt-2 text-[11px] text-text-faint">{t("ภาพประกอบเพื่ออธิบายหน้าตา ไม่ใช่ผลวิเคราะห์จริง")}</p>
    </div>
  );
}
