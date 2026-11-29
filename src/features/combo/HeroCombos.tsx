import { useCallback, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useAsync } from "@/hooks/useAsync";
import { getHeroes } from "@/services/heroes";
import { listFeaturedCombosForHero } from "@/services/combos";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { LazySection } from "@/components/LazySection";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ComboCard } from "./ComboCard";
import { t } from "@/i18n";

type CoachCombo = { name: string; note: string; heroes: string[] };

// การ์ดในหน้ารายละเอียดฮีโร่: Combo แนะนำที่มีฮีโร่ตัวนี้ (2–5 ตัว) — แหล่งเดียวกับหน้า /combo (แท็บแนะนำ)
// โหลดเมื่อเลื่อนมาใกล้เท่านั้น (LazySection) เพื่อไม่ยิง user_combos + get_user_combo_meta ทุกครั้งที่เปิดหน้า
function HeroCombosCard({ heroId, heroName, onData }: { heroId: string; heroName: string; onData?: (heroId: string, combos: CoachCombo[] | null, status: "success" | "error", retry: () => void) => void }) {
  const combos = useAsync(() => listFeaturedCombosForHero(heroId), [heroId]);
  const heroes = useAsync(() => getHeroes(), []);
  const heroData = heroes.status === "success" ? heroes.data : null;
  const comboData = combos.status === "success" ? combos.data : null;
  const byId = useMemo(() => new Map((heroData ?? []).map((h) => [h.id, h] as const)), [heroData]);
  const coachCombos = useMemo<CoachCombo[] | null>(() => {
    if (!comboData || !heroData) return null;
    return comboData.map((combo) => ({ name: combo.name, note: combo.note, heroes: combo.heroIds.map((id) => byId.get(id)?.nameTh ?? id) }));
  }, [comboData, heroData, byId]);
  const retry = useCallback(() => {
    // Retry เฉพาะคำขอที่ล้มเหลว ไม่ยิง getHeroes ซ้ำเมื่อผิดพลาดเฉพาะ Combo
    if (combos.status === "error") void combos.refetch();
    if (heroes.status === "error") void heroes.refetch();
  }, [combos.status, combos.refetch, heroes.status, heroes.refetch]);
  useEffect(() => {
    if (combos.status === "error" || heroes.status === "error") onData?.(heroId, null, "error", retry);
    else if (combos.status === "success" && heroes.status === "success" && coachCombos !== null) onData?.(heroId, coachCombos, "success", retry);
  }, [heroId, combos.status, heroes.status, coachCombos, onData, retry]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("Combo ของ {heroName}", { heroName })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {(combos.status === "loading" || heroes.status === "loading") && <Skeleton className="h-40" />}
        {combos.status === "error" && <ErrorState message={combos.message} onRetry={combos.refetch} />}
        {/* รายชื่อฮีโร่โหลดไม่สำเร็จ: เดิมการ์ดว่างเงียบๆ ต้องแจ้งและให้ลองใหม่ */}
        {combos.status !== "error" && heroes.status === "error" && <ErrorState message={heroes.message} onRetry={heroes.refetch} />}
        {combos.status === "success" && heroes.status === "success" && (
          combos.data.length === 0 ? (
            <p className="text-sm text-text-faint">{t("ยังไม่มี Combo แนะนำของฮีโร่นี้")}</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 md:items-start">
              {combos.data.map((c) => <ComboCard key={c.id} combo={c} heroes={byId} featured />)}
            </div>
          )
        )}
        <Link to="/combo" className="inline-block text-sm text-accent">{t("ดู Combo ทั้งหมด →")}</Link>
      </CardContent>
    </Card>
  );
}

export function HeroCombos(props: { heroId: string; heroName: string; eager?: boolean; onData?: (heroId: string, combos: CoachCombo[] | null, status: "success" | "error", retry: () => void) => void }) {
  return (
    <LazySection eager={props.eager}>
      <HeroCombosCard {...props} />
    </LazySection>
  );
}
