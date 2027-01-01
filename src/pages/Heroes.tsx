import { useMemo, useState } from "react";
import { Swords } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { getHeroes } from "@/services/heroes";
import { useAsync } from "@/hooks/useAsync";
import { usePersistedState } from "@/hooks/usePersistedState";
import { HeroCard } from "@/features/heroes/HeroCard";
import { RoleFilterRow, LaneFilterRow, PhaseFilterRow } from "@/features/heroes/HeroFilters";
import { heroLanes, heroRoles } from "@/lib/heroPositions";
import { heroMatchesQuery } from "@/lib/heroSearch";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import type { HeroLane, HeroPhase, HeroRole } from "@/types/hero";
import { usePreferredLaneFilter } from "@/features/heroes/HeroFilterBar";
import { t } from "@/i18n";

export function Heroes() {
  const heroes = useAsync(() => getHeroes(), []);
  const [query, setQuery] = useState("");
  // จำตัวกรองตำแหน่ง/เลนไว้แม้สลับแรงก์ (หน้าถูก remount เมื่อ rank เปลี่ยน)
  const [role, setRole] = usePersistedState<HeroRole | null>("rovlab:filter:heroes:role", null);
  const [lane, setLane] = usePersistedState<HeroLane | null>("rovlab:filter:heroes:lane", null);
  const [phase, setPhase] = usePersistedState<HeroPhase | null>("rovlab:filter:heroes:phase", null);
  const preferred = usePreferredLaneFilter();

  const filtered = useMemo(() => {
    if (heroes.status !== "success") return [];
    return heroes.data.filter((h) => {
      const matchesQuery = heroMatchesQuery(h, query);
      // ฮีโร่ที่ไปได้หลายตำแหน่ง/เลนต้องขึ้นในทุกตัวกรองที่ตรง (ใช้ roles/lanes ทั้งอาร์เรย์ ไม่ใช่แค่ค่าหลัก)
      const matchesRole = role === null || heroRoles(h).includes(role);
      const matchesLane = lane === null || heroLanes(h).includes(lane);
      const matchesPhase = phase === null || h.phase === phase;
      const matchesPreferred = !preferred.preferredLaneOnly || preferred.preferredLanes.length === 0 || heroLanes(h).some((value) => preferred.preferredLanes.includes(value));
      return matchesQuery && matchesRole && matchesLane && matchesPhase && matchesPreferred;
    });
  }, [heroes, query, role, lane, phase, preferred.preferredLaneOnly, preferred.preferredLanes]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 pb-4">
      <header className="space-y-1">
        <h1 className="font-display text-xl font-semibold sm:text-2xl">{t("ฮีโร่ทั้งหมด")}</h1>
        <p className="text-sm text-text-muted">{t("ค้นหาและเลือกฮีโร่ พร้อมกรองตามตำแหน่ง เลน และช่วงเกม")}</p>
      </header>

      <section aria-label={t("ค้นหาและกรองฮีโร่")} className="space-y-3 rounded-xl border border-border bg-bg-surface p-3 sm:p-4">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t("ค้นหาชื่อฮีโร่")}
          ariaLabel={t("ค้นหาชื่อฮีโร่")}
          className="w-full sm:max-w-md"
        />

        <div className="space-y-2">
          <RoleFilterRow value={role} onChange={setRole} />
          <LaneFilterRow value={lane} onChange={setLane} preferredLanes={preferred.preferredLanes} preferredLaneOnly={preferred.preferredLaneOnly} onPreferredLaneOnly={preferred.setPreferredLaneOnly} />
          <PhaseFilterRow value={phase} onChange={setPhase} />
        </div>
      </section>

      {heroes.status === "loading" && (
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 sm:gap-3 md:grid-cols-7 xl:grid-cols-8">
          {Array.from({ length: 16 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      )}
      {heroes.status === "error" && <ErrorState message={heroes.message} onRetry={heroes.refetch} />}
      {heroes.status === "success" && filtered.length === 0 && (
        <EmptyState icon={Swords} title={t("ไม่พบฮีโร่ที่ตรงเงื่อนไข")} description={t("ลองล้างตัวกรองหรือค้นหาด้วยคำอื่น")} />
      )}
      {heroes.status === "success" && filtered.length > 0 && (
        <section aria-label={t("ผลการค้นหาฮีโร่")} className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">{t("ฮีโร่ที่พบ")}</p>
            <p className="text-xs tabular-nums text-text-faint">{t("{length} / {length2} ตัว", { length: filtered.length, length2: heroes.data.length })}</p>
          </div>
          <div className="grid grid-cols-5 gap-2 sm:grid-cols-6 sm:gap-3 md:grid-cols-7 xl:grid-cols-8">
            {filtered.map((h) => (
              <HeroCard key={h.id} hero={h} compact />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
