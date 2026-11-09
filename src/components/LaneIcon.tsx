import { FilterIcon } from "@/components/FilterIcon";

// Decorative lane icon (the lane name is always written next to it).
// Uses the same image loading and fallback behavior as role icons.
export function LaneIcon({ icon, label, className }: { icon?: string; label: string; className?: string }) {
  return <FilterIcon icon={icon} label={label} fallback={Array.from(label)[0] ?? ""} className={className} />;
}
