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

export function Heroes() {
  const heroes = useAsync(() => getHeroes(), []);
  const [query, setQuery] = useState("");
  // จำตัวกรองตำแหน่ง/เลนไว้แม้สลับแรงก์ (หน้าถูก remount เมื่อ rank เปลี่ยน)
  const [role, setRole] = usePersistedState<HeroRole | null>("rovlab:filter:heroes:role", null);
  const [lane, setLane] = usePersistedState<HeroLane | null>("rovlab:filter:heroes:lane", null);
  const [phase, setPhase] = usePersistedState<HeroPhase | null>("rovlab:filter:heroes:phase", null);

  const filtered = useMemo(() => {
    if (heroes.status !== "success") return [];
    return heroes.data.filter((h) => {
      const matchesQuery = heroMatchesQuery(h, query);
      // ฮีโร่ที่ไปได้หลายตำแหน่ง/เลนต้องขึ้นในทุกตัวกรองที่ตรง (ใช้ roles/lanes ทั้งอาร์เรย์ ไม่ใช่แค่ค่าหลัก)
      const matchesRole = role === null || heroRoles(h).includes(role);
      const matchesLane = lane === null || heroLanes(h).includes(lane);
      const matchesPhase = phase === null || h.phase === phase;
      return matchesQuery && matchesRole && matchesLane && matchesPhase;
    });
  }, [heroes, query, role, lane, phase]);

  return (
    <div className="space-y-4">
      <h1 className="font-display text-xl font-semibold">ฮีโร่ทั้งหมด</h1>

      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="ค้นหาชื่อฮีโร่"
        ariaLabel="ค้นหาชื่อฮีโร่"
        className="md:max-w-md"
      />

      <div className="space-y-2">
        <RoleFilterRow value={role} onChange={setRole} />
        <LaneFilterRow value={lane} onChange={setLane} />
        <PhaseFilterRow value={phase} onChange={setPhase} />
      </div>

      {heroes.status === "loading" && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3 md:grid-cols-6 xl:grid-cols-8">
          {Array.from({ length: 16 }).map((_, i) => (
            <Skeleton key={i} className="aspect-square" />
          ))}
        </div>
      )}
      {heroes.status === "error" && <ErrorState message={heroes.message} onRetry={heroes.refetch} />}
      {heroes.status === "success" && filtered.length === 0 && (
        <EmptyState icon={Swords} title="ไม่พบฮีโร่ที่ตรงเงื่อนไข" description="ลองล้างตัวกรองหรือค้นหาด้วยคำอื่น" />
      )}
      {heroes.status === "success" && filtered.length > 0 && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 sm:gap-3 md:grid-cols-6 xl:grid-cols-8">
          {filtered.map((h) => (
            <HeroCard key={h.id} hero={h} compact />
          ))}
        </div>
      )}
    </div>
  );
}
