import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ShareImageButtons } from "@/features/share/ShareImageButtons";
import { useShareImage } from "@/features/share/useShareImage";
import {
  draftAssistantTemplate, formatGeneratedDate, makeFilename, preloadImages,
  type DraftImageData, type ShareHero,
} from "@/lib/share-image";
import type { HeroSummary } from "@/types/hero";
import type { DraftMode, Recommendation, TeamAnalysis } from "./analyzeTeam";
import type { TeamGap } from "./teamGaps";

const MAX = 10;
const METERS: { key: keyof TeamAnalysis; label: string }[] = [
  { key: "frontline", label: "แนวหน้า" },
  { key: "cc", label: "CC" },
  { key: "mobility", label: "ความคล่องตัว" },
  { key: "sustain", label: "การคงทน" },
  { key: "earlyGame", label: "ช่วงต้นเกม" },
  { key: "midGame", label: "ช่วงกลางเกม" },
  { key: "lateGame", label: "ช่วงปลายเกม" },
];
const MODE_LABEL: Record<DraftMode, string> = {
  firstPick: "โหมด First Pick",
  counter: "โหมดชนะทางศัตรู",
  composition: "โหมดเติมทีม",
};
const toShare = (h: HeroSummary | null): ShareHero | null => h ? { id: h.id, name: h.name, icon: h.icon } : null;

export function DraftShareBar({
  myTeam, enemyTeam, myBans, enemyBans, recs, analysis, enemyAnalysis, winProbability,
  gaps, combos, matchups, mode, contextLabel, coachText, linkShare,
}: {
  myTeam: (HeroSummary | null)[];
  enemyTeam: (HeroSummary | null)[];
  myBans: HeroSummary[];
  enemyBans: HeroSummary[];
  recs: Recommendation[];
  analysis: TeamAnalysis;
  enemyAnalysis: TeamAnalysis;
  winProbability: number | null;
  gaps: TeamGap[];
  combos: { heroes: [string, string]; reason: string }[];
  matchups: { winner: string; loser: string; level: string; reason: string; laneTip: string }[];
  mode: DraftMode;
  contextLabel: string;
  coachText: string;
  linkShare?: ReactNode;
}) {
  const [includeAi, setIncludeAi] = useState(false);
  const hasCoach = coachText.trim().length > 0;
  useEffect(() => { if (!hasCoach) setIncludeAi(false); }, [hasCoach]);
  const filled = analysis.filledSlots + enemyTeam.filter(Boolean).length;

  const build = useCallback(() => {
    const data: DraftImageData = {
      mine: myTeam.map(toShare),
      enemy: enemyTeam.map(toShare),
      recs: recs.slice(0, 5).map((r) => ({ hero: toShare(r.hero)!, stars: r.stars, tags: r.tags })),
      meters: METERS.map((m) => ({
        label: m.label, value: Number(analysis[m.key]) / MAX, enemyValue: Number(enemyAnalysis[m.key]) / MAX,
      })),
      damage: {
        physical: analysis.physicalDamage, magic: analysis.magicDamage,
        enemyPhysical: enemyAnalysis.physicalDamage, enemyMagic: enemyAnalysis.magicDamage,
      },
      winProbability,
      gaps: gaps.map(({ label, detail }) => ({ label, detail })),
      combos: combos.slice(0, 4),
      matchups: matchups.slice(0, 4),
      bans: { mine: myBans.map((h) => toShare(h)!), enemy: enemyBans.map((h) => toShare(h)!) },
      modeLabel: MODE_LABEL[mode], contextLabel,
      aiCoach: includeAi && hasCoach ? coachText : null,
      generatedDate: formatGeneratedDate(),
    };
    return { data, filename: makeFilename("rovlab-draft"), title: "RoV LAB Draft Assistant" };
  }, [myTeam, enemyTeam, myBans, enemyBans, recs, analysis, enemyAnalysis, winProbability, gaps, combos, matchups, mode, contextLabel, includeAi, hasCoach, coachText]);

  const share = useShareImage(draftAssistantTemplate, build);
  const preloadShareIcons = useCallback(() => {
    const icons = [...myTeam, ...enemyTeam, ...myBans, ...enemyBans, ...recs.slice(0, 5).map((r) => r.hero)].map((h) => h?.icon ?? "");
    preloadImages(icons);
  }, [myTeam, enemyTeam, myBans, enemyBans, recs]);

  return (
    <div className="space-y-2">
      <div className="contents" onPointerEnter={preloadShareIcons} onPointerDown={preloadShareIcons} onFocus={preloadShareIcons}>
        <ShareImageButtons busy={share.busy} pending={share.pending} disabled={filled === 0} onShare={share.share} onDownload={share.download} extra={linkShare} />
      </div>
      {hasCoach && (
        <label className="flex items-center gap-2 text-xs text-text-muted">
          <input type="checkbox" checked={includeAi} onChange={(e) => setIncludeAi(e.target.checked)} className="h-4 w-4 accent-[#E8A33D]" />
          ใส่ผล Coach AI ในรูป
        </label>
      )}
      <p className="text-[11px] text-text-faint">รูปจะแสดงผลวิเคราะห์ทั้งสองทีม, ความได้เปรียบ, จุดที่ทีมยังขาด และข้อมูลชนะทาง/คอมโบที่ตรวจพบ พร้อมป้าย HEURISTIC เสมอ</p>
      <p className="text-[11px] text-text-faint">ลิงก์แชร์ทั้งซีรีส์ (ทุกเกมรวมแบน) ผ่านการเผยแพร่ใน Community ผู้รับเปิดดูได้โดยไม่ต้องล็อกอิน</p>
    </div>
  );
}
