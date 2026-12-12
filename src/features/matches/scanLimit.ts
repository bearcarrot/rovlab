/** Game Analysis is one OCR request with at most three images, for every role including admins. */
export const MAX_SCAN_IMAGES = 3;

export function isScanImageCountAllowed(count: number): boolean {
  return Number.isInteger(count) && count >= 1 && count <= MAX_SCAN_IMAGES;
}
