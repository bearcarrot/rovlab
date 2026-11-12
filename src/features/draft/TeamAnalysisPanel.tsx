import { TeamGaps } from "./TeamGaps";
import { TeamMeters } from "./TeamMeters";
import type { TeamAnalysis } from "./analyzeTeam";
import type { TeamGap } from "./teamGaps";

interface TeamAnalysisPanelProps {
  analysis: TeamAnalysis;
  gaps?: TeamGap[];
  showGaps?: boolean;
  enemy?: TeamAnalysis;
  winProbability?: number | null;
}

// จุดประกอบการวิเคราะห์ทีมแบบกลาง ใช้ร่วมกันทุกหน้าที่ต้องแสดง Team Gaps + Team Meters
// เกณฑ์คำนวณอยู่ใน analyzeTeam/teamGaps และรูปแบบการแสดงผลอยู่ที่ TeamMeters/TeamGaps
export function TeamAnalysisPanel({
  analysis,
  gaps = [],
  showGaps = true,
  enemy,
  winProbability,
}: TeamAnalysisPanelProps) {
  return (
    <div className="space-y-2">
      {showGaps && <TeamGaps gaps={gaps} filledSlots={analysis.filledSlots} />}
      <TeamMeters analysis={analysis} enemy={enemy} winProbability={winProbability} />
    </div>
  );
}
