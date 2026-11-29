// English pack names: one shell pack (loaded before first render) and one per group of lazy routes (src/App.tsx).
export const PACK_NAMES = [
  "shell", "heroes", "tierlist", "counter", "combo", "draft", "matchup", "build", "gamedata",
  "matches", "profile", "auth", "stats", "learn", "feed", "legal", "misc",
] as const;

export type PackName = (typeof PACK_NAMES)[number];
