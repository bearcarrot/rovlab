/** One-time compatibility mapping for accounts that still have the old Role-based profile field. */
const ROLE_TO_LANES: Record<string, string[]> = {
  assassin: ["jungle"],
  fighter: ["slayer"],
  mage: ["mid"],
  carry: ["abyssal"],
  support: ["roaming"],
  tank: ["roaming"],
};

const LANE_ORDER = ["slayer", "jungle", "mid", "abyssal", "roaming"];

export function legacyRolesToLanes(roles: readonly string[] | null | undefined): string[] {
  const lanes = new Set<string>();
  for (const role of roles ?? []) {
    for (const lane of ROLE_TO_LANES[role.trim().toLowerCase()] ?? []) lanes.add(lane);
  }
  return LANE_ORDER.filter((lane) => lanes.has(lane));
}
