// Rank (ranked single game) draft rules: 5 shared bans (no alternating), then picks 1-2-2-2-2-1.
// Pure: the turn is always derived from the draft state, so undo/redo/reset need no extra state.
// Separate from competitive.ts / createSeries("single") on purpose: nothing here touches the competitive turn order.
export type TeamKey = "mine" | "enemy";
interface TeamDraft {
  bans: readonly string[];
  picks: readonly (string | null)[];
}
export interface RankGame {
  mine: TeamDraft;
  enemy: TeamDraft;
}

export const RANK_BANS = 5;
export const RANK_PICK_ORDER = [1, 2, 2, 2, 2, 1] as const;
const CUM = RANK_PICK_ORDER.reduce<number[]>((a, n) => [...a, (a[a.length - 1] ?? 0) + n], []); // 1,3,5,7,9,10

export type RankTurn =
  | { kind: "ban"; made: number; remaining: number }
  | {
      kind: "pick";
      team: TeamKey;
      step: number; // 0..5 index into RANK_PICK_ORDER
      left: number; // picks this team still makes in this step
      /** Maps onto the AI engine's phase: first 5 picks = 2 (early), last 5 = 4 (completion). */
      phase: 2 | 4;
    };

const other = (t: TeamKey): TeamKey => (t === "mine" ? "enemy" : "mine");
export const rankBanCount = (g: RankGame) => g.mine.bans.length + g.enemy.bans.length;
const pickCount = (g: RankGame) => g.mine.picks.filter(Boolean).length + g.enemy.picks.filter(Boolean).length;

/** null = draft complete (5 bans and 10 picks). */
export function getRankTurn(g: RankGame, first: TeamKey): RankTurn | null {
  const bans = rankBanCount(g);
  if (bans < RANK_BANS) return { kind: "ban", made: bans, remaining: RANK_BANS - bans };
  const made = pickCount(g);
  const step = CUM.findIndex((c) => made < c);
  if (step < 0) return null;
  return { kind: "pick", team: step % 2 === 0 ? first : other(first), step, left: CUM[step] - made, phase: step < 3 ? 2 : 4 };
}

const used = (g: RankGame, slug: string) =>
  [...g.mine.bans, ...g.enemy.bans, ...g.mine.picks, ...g.enemy.picks].includes(slug);

export function canBan(g: RankGame, first: TeamKey, slug: string): boolean {
  return getRankTurn(g, first)?.kind === "ban" && !used(g, slug);
}

export function canPick(g: RankGame, first: TeamKey, team: TeamKey, slug: string): boolean {
  const t = getRankTurn(g, first);
  return t?.kind === "pick" && t.team === team && !used(g, slug);
}
