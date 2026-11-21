export const DEFAULT_PRO_SOURCE_KEY = "RoV_Pro_League/2026/Winter/Statistics";
export const DEFAULT_PRO_SOURCE_LABEL = "RoV Pro League · 2026 Winter";

/** Keep legacy rank_tier='pro' reserved for RPL so old clients never mix other tournaments into it. */
export function proDbRank(sourceKey: string): string {
  return sourceKey === DEFAULT_PRO_SOURCE_KEY ? "pro" : `pro:${sourceKey}`;
}

/** Liquipedia pages are stored as exact relative paths, e.g. Tournament/Season/Statistics. */
export function isValidProSourcePage(page: string): boolean {
  return /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\/Statistics$/.test(page);
}
