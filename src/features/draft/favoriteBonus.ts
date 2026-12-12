/** Small, fixed comfort bonus for a player's saved favorites. Kept separate from patch statistics. */
export const FAVORITE_PICK_POINTS = 1.25;

export function favoritePickBonus(isFavorite: boolean): number {
  return isFavorite ? FAVORITE_PICK_POINTS : 0;
}
