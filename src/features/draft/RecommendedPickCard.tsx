import { Link } from "react-router-dom";
import { AlertTriangle, Star } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HeroIcon } from "@/components/HeroIcon";
import { MATCHUP_STARS, StarRating } from "@/features/heroes/MatchupStars";
import type { HeroSummary } from "@/types/hero";
import type { Recommendation, RecommendTag, RiskLabel } from "./analyzeTeam";
import type { CustomTierMap } from "./customTier";
import { CustomTierChip } from "./CustomTierChip";
import { t as tr } from "@/i18n";

const TAG_LABEL: Record<RecommendTag, string> = {
  firstPick: "First Pick",
  counter: "ชนะทางศัตรู",
  synergy: "คอมโบ",
};

// The same text analyzeTeam puts in rec.reasons ("ชนะทาง X (ระดับ…)"), up to the level, in the current language.
const winPrefix = (enemy: string) => tr("ชนะทาง {nameTh} (ระดับ{v})", { nameTh: enemy, v: "\u0000" }).split("\u0000")[0];

// rec.risk มาจากระดับความยากของฮีโร่ (hero.difficulty) ไม่ใช่ความเสี่ยงของดราฟต์ — ความเสี่ยงจริงอยู่ที่ warnings
// จึงแสดงเป็น "ความยากในการเล่น" เพื่อไม่ให้ขัดกับคำเตือนที่ขึ้นในการ์ดเดียวกัน
const DIFFICULTY_LABEL: Record<RiskLabel, string> = { ต่ำ: "ง่าย", กลาง: "ปานกลาง", สูง: "ยาก" };
// เหตุผลที่แสดงทันที (ที่เหลือซ่อนไว้ใน "ดูเหตุผลเพิ่มเติม")
const VISIBLE_REASONS = 2;

// การ์ดฮีโร่ที่ระบบแนะนำ — การถาม Coach AI ย้ายไปอยู่ที่ปุ่มลอย (FAB) ของหน้า Draft แล้ว (ดู DraftAssistant)
// heroes: รายการฮีโร่ทั้งหมด ใช้หาไอคอนของศัตรูที่ถูกชนะทาง/คู่คอมโบ (หาไม่เจอ = แสดงเป็นชื่อแทน)
// customTiers: เทียร์จาก "Tier List ของฉัน" ที่ผู้ใช้เลือก (null/ไม่ส่ง = ใช้เทียร์จากสถิติเหมือนเดิม) เปลี่ยนแค่ป้าย ไม่กระทบคะแนนแนะนำ
export function RecommendedPickCard({
  rec,
  onPick,
  heroes,
  customTiers,
}: {
  rec: Recommendation;
  onPick: () => void;
  heroes?: HeroSummary[];
  customTiers?: CustomTierMap | null;
}) {
  // คอมโบที่แอดมินยังไม่ได้กรอกคำอธิบาย: บอกตรงๆ แทนการเงียบ
  const missingCombos = rec.details.combos.filter((c) => !c.reason);
  const hasMechanism = rec.explain.length > 0 || missingCombos.length > 0;
  const wins = rec.details.counters.filter((c) => c.direction === "wins");
  const { combos } = rec.details;
  const { stat } = rec.hero;
  const ct = customTiers ? customTiers.get(rec.hero.id) : undefined;
  const byName = (name: string) => heroes?.find((h) => h.nameTh === name);
  // บรรทัด "ชนะทาง X (ระดับ…)" / "คอมโบกับ X" ซ้ำกับแถวไอคอนด้านล่าง จึงไม่แสดงซ้ำ (reasons เดิมยังอยู่ใน rec สำหรับที่อื่น)
  const reasons = rec.reasons.filter(
    (r) => !wins.some((c) => r.startsWith(winPrefix(c.enemy))) && !combos.some((c) => r === tr("คอมโบกับ {nameTh}", { nameTh: c.partner }))
  );
  const shownReasons = reasons.slice(0, VISIBLE_REASONS);
  const moreReasons = reasons.slice(VISIBLE_REASONS);
  const hasMore = moreReasons.length > 0 || hasMechanism;

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to={`/heroes/${rec.hero.slug}`} aria-label={rec.hero.nameTh} className="shrink-0">
            <HeroIcon icon={rec.hero.icon} name={rec.hero.name} className="h-11 w-11" />
          </Link>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <CardTitle translate="no" className="max-w-full truncate">{rec.hero.nameTh}</CardTitle>
            {customTiers ? (
              ct ? (
                <CustomTierChip tier={ct} />
              ) : (
                <Badge>—</Badge>
              )
            ) : stat.hasStats ? (
              <Badge tier={stat.tier}>{stat.tier}</Badge>
            ) : (
              <Badge>N/A</Badge>
            )}
          </div>
        </div>
        {/* 1–5 ดาวบนขวา = คะแนนแนะนำภาพรวมเสมอ (คนละความหมายกับระดับชนะทางในแถวด้านล่าง ซึ่งมีป้ายข้อความกำกับ) */}
        <div
          role="img"
          aria-label={tr("คะแนนแนะนำภาพรวม {stars} จาก 5", { stars: rec.stars })}
          title={tr("คะแนนแนะนำภาพรวม (ไม่ใช่ระดับการชนะทาง)")}
          className="flex shrink-0"
        >
          {Array.from({ length: 5 }).map((_, i) => (
            <Star key={i} className={`h-3.5 w-3.5 ${i < rec.stars ? "fill-accent text-accent" : "text-border"}`} />
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        {rec.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {rec.tags.map((t) => (
              <span
                key={t}
                className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent"
              >
                {tr(TAG_LABEL[t])}
              </span>
            ))}
          </div>
        )}

        {/* คำเตือนอยู่ก่อนปุ่มเลือก และขึ้นก่อนรายละเอียด เพราะเป็นข้อมูลที่กระทบการตัดสินใจที่สุด */}
        {rec.warnings.length > 0 && (
          <ul className="space-y-1 text-sm text-warn">
            {rec.warnings.map((w) => (
              <li key={w} className="flex gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}

        {wins.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-text-muted">
            <span>{tr("ชนะทาง")}</span>
            {wins.map((c) => {
              const m = MATCHUP_STARS[c.strength];
              const e = byName(c.enemy);
              return (
                <span key={c.enemy} title={c.enemy} className="inline-flex items-center gap-1.5">
                  {e ? (
                    <>
                      <HeroIcon icon={e.icon} name={e.name} className="h-8 w-8" />
                      <span className="sr-only">{c.enemy}</span>
                    </>
                  ) : (
                    <span className="text-text">{c.enemy}</span>
                  )}
                  <StarRating stars={m.stars} label={m.label} />
                  {/* ป้ายระดับเป็นข้อความ: ไม่พึ่ง tooltip (ใช้ไม่ได้บนทัช) และแยกจากดาวคะแนนภาพรวมชัดเจน */}
                  <span aria-hidden="true" className="text-xs text-text-muted">
                    {c.level}
                  </span>
                </span>
              );
            })}
          </div>
        )}
        {combos.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-text-muted">
            <span>{tr("คอมโบกับ")}</span>
            {combos.map((c) => {
              const p = byName(c.partner);
              return (
                <span key={c.partner} title={c.partner} className="inline-flex items-center">
                  {p ? (
                    <>
                      <HeroIcon icon={p.icon} name={p.name} className="h-8 w-8" />
                      <span className="sr-only">{c.partner}</span>
                    </>
                  ) : (
                    <span className="text-text">{c.partner}</span>
                  )}
                </span>
              );
            })}
          </div>
        )}
        <p className="text-xs text-text-muted">{tr("ความยากในการเล่น:")}{" "}{tr(DIFFICULTY_LABEL[rec.risk])}</p>
        <ul className="space-y-1 text-sm text-text-muted">
          {shownReasons.map((r) => <li key={r}>• {r}</li>)}
        </ul>

        {/* เหตุผลที่เหลือ + กลไกคอมโบ/ชนะทาง จากข้อมูลที่แอดมินกรอกไว้ — พับไว้เพื่อลดความแน่นของการ์ด */}
        {hasMore && (
          <details className="group rounded-lg border border-border bg-bg-raised text-xs">
            <summary className="flex min-h-11 cursor-pointer list-none items-center px-2 font-medium text-text-muted">
              {tr("ดูเหตุผลเพิ่มเติม")}</summary>
            <div className="space-y-2 px-2 pb-2 leading-relaxed text-text">
              {moreReasons.length > 0 && (
                <ul className="space-y-1 text-text-muted">
                  {moreReasons.map((r) => <li key={r}>• {r}</li>)}
                </ul>
              )}
              {hasMechanism && (
                <div className="space-y-1">
                  <p className="font-medium text-text-muted">{tr("ทำงานยังไง")}</p>
                  {rec.explain.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                  {missingCombos.map((c) => (
                    <p key={c.partner} className="text-text-faint">
                      {rec.hero.nameTh} + {c.partner}{tr(": ยังไม่มีคำอธิบายกลไกในระบบ")}</p>
                  ))}
                </div>
              )}
            </div>
          </details>
        )}

        <button
          type="button"
          onClick={onPick}
          className="min-h-11 w-full rounded-lg bg-accent text-sm font-semibold text-accent-fg hover:bg-accent/90"
        >
          {tr("เลือกฮีโร่นี้")}</button>
      </CardContent>
    </Card>
  );
}
