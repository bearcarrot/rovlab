// Small pure helpers shared by Draft + Tier List "My / Community" features.

// One timeAgo for the whole app (lib/timeAgo.ts); re-exported here so existing imports keep working.
export { timeAgo } from "../../lib/timeAgo.ts";

const COPY_SUFFIX = " (Copy)";

/** "Name" -> "Name (Copy)", truncating the base so the result still fits `max` characters. */
export function copyName(name: string, max: number): string {
  const base = name.trim() || "Untitled";
  return base.length + COPY_SUFFIX.length <= max
    ? base + COPY_SUFFIX
    : base.slice(0, Math.max(0, max - COPY_SUFFIX.length)) + COPY_SUFFIX;
}
