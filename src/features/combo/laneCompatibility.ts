/**
 * Whether every selected hero can be assigned a different lane.
 * Flexible heroes may take any lane in their lanes[] list. Missing lane data is treated as
 * unknown (not a collision), matching the recommender's conservative fallback.
 */
export function canAssignDistinctLanes(lanesByHero: readonly (readonly string[])[]): boolean {
  if (lanesByHero.length <= 1 || lanesByHero.some((lanes) => lanes.length === 0)) return true;
  const options = lanesByHero
    .map((lanes) => [...new Set(lanes)])
    .sort((a, b) => a.length - b.length);
  const used = new Set<string>();
  const assign = (index: number): boolean => {
    if (index >= options.length) return true;
    for (const lane of options[index]) {
      if (used.has(lane)) continue;
      used.add(lane);
      if (assign(index + 1)) return true;
      used.delete(lane);
    }
    return false;
  };
  return assign(0);
}
