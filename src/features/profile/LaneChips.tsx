import { FilterIcon } from "@/components/FilterIcon";
import { Chip, LANE_OPTIONS, useFilterIcons } from "@/features/heroes/HeroFilters";
import { sortByOrder } from "@/services/filterIcons";
import { cn } from "@/lib/utils";

export function LaneMultiSelect({ value, onToggle }: { value: string[]; onToggle: (lane: string) => void }) {
  const icons = useFilterIcons();
  return (
    <div className="flex flex-wrap gap-2">
      {sortByOrder(LANE_OPTIONS, icons.laneOrder).map((lane) => (
        <Chip
          key={lane.value}
          active={value.includes(lane.value)}
          onClick={() => onToggle(lane.value)}
          label={icons.laneLabels[lane.value] ?? lane.label}
          icon={icons.lanes[lane.value]}
          showLabel
          reserveIconSpace
        />
      ))}
    </div>
  );
}

export function LaneBadges({ lanes, priority = false }: { lanes: string[]; priority?: boolean }) {
  const icons = useFilterIcons();
  const shown = sortByOrder(LANE_OPTIONS.filter((lane) => lanes.includes(lane.value)), icons.laneOrder);
  return (
    <div className="flex flex-wrap gap-2">
      {shown.map((lane) => {
        const icon = icons.lanes[lane.value];
        return (
          <span key={lane.value} className="flex items-center gap-1.5 rounded-full border border-accent bg-accent px-2.5 py-1.5 text-xs font-medium text-accent-fg">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              <FilterIcon icon={icon} label={icons.laneLabels[lane.value] ?? lane.label} className="h-5 w-5 icon-on-accent" priority={priority} />
            </span>
            {icons.laneLabels[lane.value] ?? lane.label}
          </span>
        );
      })}
    </div>
  );
}
