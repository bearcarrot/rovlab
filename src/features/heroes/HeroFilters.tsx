import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { FilterChip as Chip, filterChipClass } from "@/components/ui/filter-chip";
import { getCachedFilterIcons, getFilterIcons, sortByOrder, type FilterIcons } from "@/services/filterIcons";
import type { HeroLane, HeroPhase, HeroRole, Tier } from "@/types/hero";
import { lang } from "@/i18n";
import { ROLE_EN } from "@/i18n/terms";
import { t as tr } from "@/i18n";

// Fallback labels / order, used until the DB (hero_roles / hero_lanes) loads or when it has no row for a code.
// The names and order actually shown come from the DB (label, sort_order) — see useFilterIcons().
export const ROLE_OPTIONS: { value: HeroRole; label: string }[] = [
  { value: "assassin", label: "แอแซสซิน" },
  { value: "fighter", label: "ไฟท์เตอร์" },
  { value: "mage", label: "เมจ" },
  { value: "carry", label: "แครี่" },
  { value: "support", label: "ซัพพอร์ต" },
  { value: "tank", label: "แทงค์" },
];

// value เป็นรหัสที่ผูกกับ DB (CHECK ใน hero_lanes / heroes.lane) ห้ามเปลี่ยนเอง
export const LANE_OPTIONS: { value: HeroLane; label: string }[] = [
  { value: "slayer", label: "Slayer" },
  { value: "jungle", label: "Jungle" },
  { value: "mid", label: "Mid" },
  { value: "abyssal", label: "Abyssal" },
  { value: "roaming", label: "Roaming" },
];

// ลำดับ Tier ที่ใช้ทั้งชิปกรองและการจัดกลุ่มในหน้า Tier List
export const TIER_OPTIONS: Tier[] = ["S+", "S", "A", "B", "C"];

export const PHASE_OPTIONS: { value: HeroPhase; label: string }[] = [
  { value: "early", label: "ต้นเกม" },
  { value: "mid", label: "กลางเกม" },
  { value: "late", label: "ท้ายเกม" },
];

const NO_ICONS: FilterIcons = { roles: {}, lanes: {}, roleLabels: {}, laneLabels: {}, roleOrder: [], laneOrder: [] };

// Icons, names and order come from the DB (hero_roles / hero_lanes). Until they load, or if none are set,
// chips render the fallback names/order above, text only.
export function useFilterIcons(): FilterIcons {
  const [icons, setIcons] = useState<FilterIcons>(() => getCachedFilterIcons() ?? NO_ICONS);
  useEffect(() => {
    let cancelled = false;
    void getFilterIcons().then((v) => {
      if (!cancelled) setIcons(v);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return icons;
}

// Role / lane display names from the DB, for places that show a name outside the chips (cards, detail page).
export function useFilterLabels() {
  const icons = useFilterIcons();
  return {
    roleLabel: (code: string) => (lang === "en" ? ROLE_EN[code] : undefined) ?? icons.roleLabels[code] ?? ROLE_OPTIONS.find((o) => o.value === code)?.label ?? code,
    laneLabel: (code: string) => icons.laneLabels[code] ?? LANE_OPTIONS.find((o) => o.value === code)?.label ?? code,
  };
}

export { FilterChip as Chip } from "@/components/ui/filter-chip";

export function RoleFilterRow({ value, onChange }: { value: HeroRole | null; onChange: (v: HeroRole | null) => void }) {
  const icons = useFilterIcons();
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
      <Chip active={value === null} onClick={() => onChange(null)} label={tr("ทั้งหมด")} />
      {sortByOrder(ROLE_OPTIONS, icons.roleOrder).map((r) => (
        <Chip
          key={r.value}
          active={value === r.value}
          onClick={() => onChange(value === r.value ? null : r.value)}
          label={(lang === "en" ? ROLE_EN[r.value] : undefined) ?? icons.roleLabels[r.value] ?? r.label}
          icon={icons.roles[r.value]}
          reserveIconSpace
        />
      ))}
    </div>
  );
}

export function LaneFilterRow({ value, onChange, preferredLanes = [], preferredLaneOnly = false, onPreferredLaneOnly }: { value: HeroLane | null; onChange: (v: HeroLane | null) => void; preferredLanes?: string[]; preferredLaneOnly?: boolean; onPreferredLaneOnly?: (v: boolean) => void }) {
  const icons = useFilterIcons();
  const visibleLanes = sortByOrder(LANE_OPTIONS, icons.laneOrder).filter(
    (lane) => !preferredLaneOnly || preferredLanes.includes(lane.value)
  );

  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
      <Chip active={value === null} onClick={() => onChange(null)} label={tr("ทุกเลน")} />
      {visibleLanes.map((lane) => (
        <Chip
          key={lane.value}
          active={value === lane.value}
          onClick={() => onChange(value === lane.value ? null : lane.value)}
          label={icons.laneLabels[lane.value] ?? lane.label}
          icon={icons.lanes[lane.value]}
          reserveIconSpace
        />
      ))}
      {preferredLanes.length > 0 && onPreferredLaneOnly && (
        <button
          type="button"
          aria-label={tr("กรองเลนที่ถนัด")}
          title={tr("กรองเลนที่ถนัด")}
          aria-pressed={preferredLaneOnly}
          onClick={() => {
            const next = !preferredLaneOnly;
            onPreferredLaneOnly(next);
            if (next && value !== null && !preferredLanes.includes(value)) onChange(null);
          }}
          className={`${filterChipClass(preferredLaneOnly)} !min-h-11 h-11 w-11 justify-center px-0`}
        >
          <Star
            className={`h-6 w-6 ${preferredLaneOnly ? "text-accent-fg" : "text-accent"}`}
            fill="currentColor"
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  );
}

export function PhaseFilterRow({ value, onChange }: { value: HeroPhase | null; onChange: (v: HeroPhase | null) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1" role="group" aria-label={tr("ช่วงเกมที่ฮีโร่แข็งแกร่ง")}>
      <Chip active={value === null} onClick={() => onChange(null)} label={tr("ทุกช่วงเกม")} />
      {PHASE_OPTIONS.map((p) => (
        <Chip key={p.value} active={value === p.value} onClick={() => onChange(value === p.value ? null : p.value)} label={tr(p.label)} />
      ))}
    </div>
  );
}

export function TierFilterRow({ value, onChange }: { value: Tier | null; onChange: (v: Tier | null) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
      <Chip active={value === null} onClick={() => onChange(null)} label={tr("ทั้งหมด")} />
      {TIER_OPTIONS.map((t) => (
        <Chip key={t} active={value === t} onClick={() => onChange(value === t ? null : t)} label={t} />
      ))}
    </div>
  );
}
