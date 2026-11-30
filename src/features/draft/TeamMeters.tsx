import { Progress } from "@/components/ui/progress";
import { DraftWinProbability } from "./DraftWinProbability";
import type { TeamAnalysis } from "./analyzeTeam";
import { t } from "@/i18n";

const MAX = 10; // heuristic ceiling per dimension, for bar scaling only

const ROWS: { key: keyof TeamAnalysis; label: string }[] = [
  { key: "frontline", label: "แนวหน้า" },
  { key: "cc", label: "CC" },
  { key: "mobility", label: "ความคล่องตัว" },
  { key: "sustain", label: "การคงทน" },
  { key: "earlyGame", label: "ความแข็งแกร่งช่วงต้นเกม" },
  { key: "midGame", label: "ความแข็งแกร่งช่วงกลางเกม" },
  { key: "lateGame", label: "ความแข็งแกร่งช่วงปลายเกม" },
];

// tag = ป้ายหน้าแถบ ใช้ตอนเทียบสองทีมเท่านั้น
function DamageBar({ a, tag }: { a: TeamAnalysis; tag?: string }) {
  const total = a.physicalDamage + a.magicDamage;
  return (
    <div className="flex items-center gap-2">
      {tag && <span className="w-12 shrink-0 text-[11px] text-text-faint">{tag}</span>}
      <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-bg-raised">
        {/* physical red, magic blue: the same colors as the game's skill tags (lib/effectTags.ts) */}
        <div className="h-full bg-loss" style={{ width: total ? `${(a.physicalDamage / total) * 100}%` : "50%" }} />
        <div className="h-full bg-rift" style={{ width: total ? `${(a.magicDamage / total) * 100}%` : "50%" }} />
      </div>
    </div>
  );
}

// enemy = ผลวิเคราะห์ทีมศัตรู (ส่งมาเมื่อเลือกศัตรูมากพอแล้วเท่านั้น); ไม่ส่ง = แสดงเฉพาะทีมเรา
export function TeamMeters({ analysis, enemy, winProbability }: { analysis: TeamAnalysis; enemy?: TeamAnalysis; winProbability?: number | null }) {
  const phaseHeroes = analysis.phaseHeroes ?? 0;
  return (
    <div className="space-y-3">
      {winProbability !== null && winProbability !== undefined && enemy && (
        <DraftWinProbability mine={winProbability} enemy={100 - winProbability} />
      )}
      <div>
        <div className="mb-1 flex justify-between text-xs text-text-muted">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-loss" />
            {t("ดาเมจกายภาพ")}</span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rift" />
            {t("ดาเมจเวท")}</span>
        </div>
        <div className="space-y-1">
          <DamageBar a={analysis} tag={enemy ? t("ทีมคุณ") : undefined} />
          {enemy && <DamageBar a={enemy} tag={t("ศัตรู")} />}
        </div>
      </div>
      {enemy && (
        <div className="flex items-center gap-3 text-[11px] text-text-faint">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-accent" />
            {t("ทีมคุณ")}</span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-text-faint" />
            {t("ศัตรู")}</span>
        </div>
      )}
      {ROWS.map((r) => (
        <div key={r.key}>
          <div className="mb-1 flex justify-between text-xs text-text-muted">
            <span>{t(r.label)}</span>
          </div>
          <Progress value={(Number(analysis[r.key] ?? 0) / MAX) * 100} />
          {enemy && <Progress className="mt-1" barClassName="bg-text-faint" value={(Number(enemy[r.key] ?? 0) / MAX) * 100} />}
        </div>
      ))}
      <p className="pt-1 text-[11px] text-text-faint">
        {t("* ประเมินจาก Role ของฮีโร่ (Heuristic) ไม่ใช่ข้อมูลระดับสกิล")}{phaseHeroes > 0 && t(" · ช่วงเกม: ทีมงานกำหนด {phaseHeroes}/{filledSlots} ตัว ที่เหลือดูจาก Role", { phaseHeroes, filledSlots: analysis.filledSlots })}
      </p>
    </div>
  );
}
