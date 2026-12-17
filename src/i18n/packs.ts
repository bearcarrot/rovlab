// English pack names: shell (loaded before the first render), common (strings shared by several lazy routes,
// loaded with every route pack) and one per group of lazy routes (src/App.tsx).
export const PACK_NAMES = [
  "shell", "common", "heroes", "tierlist", "counter", "combo", "draft", "matchup", "build", "gamedata",
  "matches", "friends", "profile", "auth", "stats", "learn", "feed", "legal", "misc", "macro",
] as const;

export type PackName = (typeof PACK_NAMES)[number];
