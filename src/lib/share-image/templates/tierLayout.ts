// Shared geometry for landscape Tier List share images.
// Kept dependency-free so layout calculations can be unit tested.

export const W = 1600;
export const H = 900;
export const PAD = 48;
export const HEADER_H = 190;
export const FOOTER_H = 112;
export const LABEL_W = 140;
export const GAP = 8;
export const ROW_GAP = 12;
export const ROW_PAD = 12;
export const MIN_ROW_H = 68;
export const TIER_ICON_SIZE = 88;

export interface Plan {
  size: number;
  perRow: number;
  heights: number[];
  rowGap: number;
  pad: number;
  fits: boolean;
}

export function layout(tiers: { heroes: unknown[] }[]): Plan {
  const size = TIER_ICON_SIZE;
  const pad = ROW_PAD;
  const rowGap = ROW_GAP;
  const areaW = W - PAD * 2 - LABEL_W - pad * 2;
  const perRow = Math.max(1, Math.floor((areaW + GAP) / (size + GAP)));
  const heights = tiers.map((t) =>
    Math.max(MIN_ROW_H, Math.ceil(t.heroes.length / perRow) * (size + GAP) - GAP + pad * 2)
  );
  const requiredH = HEADER_H + heights.reduce((a, b) => a + b, 0) +
    rowGap * Math.max(0, tiers.length - 1) + FOOTER_H + 24;
  return { size, perRow, heights, rowGap, pad, fits: requiredH <= H };
}

export function tierListHeight(tiers: { heroes: unknown[] }[]): number {
  const p = layout(tiers);
  const body = p.heights.reduce((a, b) => a + b, 0) +
    p.rowGap * Math.max(0, tiers.length - 1);
  return Math.max(H, HEADER_H + body + FOOTER_H + 24);
}

// ---- Lane grid variant (Tier rows x lane columns) ----
// The canvas grows vertically when necessary; it never drops heroes or custom Tier rows.

export const GRID_LABEL_W = 88;
export const GRID_HEAD_H = 64;
export const GRID_CELL_PAD = 8;
export const GRID_ROW_GAP = 10;
export const GRID_MIN_ROW_H = 64;
export const GRID_MIN_H = H;
export const GRID_MAX_TARGET_H = 3600;
const GRID_SIZES = [48, 44, 40, 36, 32, 28, 24];

export interface GridPlan {
  /** x of the first lane column, and the width of each column */
  x0: number;
  colW: number;
  size: number;
  perRow: number;
  rowHeights: number[];
  /** y of the first Tier row */
  rowsTop: number;
  /** total image height */
  height: number;
}

/** counts[row][column] = number of heroes in that cell; cols >= 1 (lanes plus optional "other"). */
export function planLaneGrid(counts: number[][], cols: number): GridPlan {
  const x0 = PAD + GRID_LABEL_W + GAP;
  const colW = Math.floor((W - PAD - x0 - GAP * (cols - 1)) / cols);
  const rowsTop = HEADER_H + GRID_HEAD_H;
  let result!: GridPlan;
  for (const size of GRID_SIZES) {
    const perRow = Math.max(1, Math.floor((colW - GRID_CELL_PAD * 2 + GAP) / (size + GAP)));
    const rowHeights = counts.map((r) => {
      const lines = Math.max(0, ...r.map((n) => Math.ceil(n / perRow)));
      return Math.max(GRID_MIN_ROW_H, lines * (size + GAP) - GAP + GRID_CELL_PAD * 2);
    });
    const body = rowHeights.reduce((a, b) => a + b, 0) +
      GRID_ROW_GAP * Math.max(0, counts.length - 1);
    const height = Math.max(GRID_MIN_H, rowsTop + body + FOOTER_H + 24);
    result = { x0, colW, size, perRow, rowHeights, rowsTop, height };
    if (height <= GRID_MAX_TARGET_H) return result;
  }
  return result;
}
