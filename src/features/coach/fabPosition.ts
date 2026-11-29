// Coach AI button position (pure, no runtime imports). The button remembers where it was dragged in CSS pixels, so a
// position saved on a wider screen (iPad at 50% page zoom, landscape -> portrait, a narrower window) must be pulled
// back inside the current screen whenever it is shown.

export type FabPosition = { x: number; y: number };

export const FAB_SIZE = 64; // h-16 w-16
export const FAB_MARGIN = 8;

export function clampFabPosition(p: FabPosition, viewport: { width: number; height: number }): FabPosition {
  const maxX = Math.max(FAB_MARGIN, viewport.width - FAB_SIZE - FAB_MARGIN);
  const maxY = Math.max(FAB_MARGIN, viewport.height - FAB_SIZE - FAB_MARGIN);
  return { x: Math.min(maxX, Math.max(FAB_MARGIN, p.x)), y: Math.min(maxY, Math.max(FAB_MARGIN, p.y)) };
}

export function parseFabPosition(raw: string | null): FabPosition | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { x?: unknown; y?: unknown };
    return typeof v.x === "number" && typeof v.y === "number" && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
}
