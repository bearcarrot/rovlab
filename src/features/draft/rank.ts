// Rank (ranked single game) draft rules: 10 bans (5 per team, any order, no alternation), then picks 1-2-2-2-2-1.
// Pure: the turn is always derived from the draft state, so undo/redo/reset need no extra state.
// Separate from competitive.ts / createSeries("single") on purpose: nothing here touches the competitive turn order.
import type { CurrentTurn } from "./competitive";

export type TeamKey = "mine" | "enemy";
interface TeamDraft {
  bans: readonly string[];
  picks: readonly (string | null)[];
}
export interface RankGame {
  mine: TeamDraft;
  enemy: TeamDraft;
}

// Bans are stored per team (same shape as every other draft), 5 each = 10 in total. series.ts caps saved bans at 5 per team.
export const RANK_BANS_PER_TEAM = 5;
export const RANK_BANS = RANK_BANS_PER_TEAM * 2;
export const RANK_PICK_ORDER = [1, 2, 2, 2, 2, 1] as const;
const CUM = RANK_PICK_ORDER.reduce<number[]>((a, n) => [...a, (a[a.length - 1] ?? 0) + n], []); // 1,3,5,7,9,10

export type RankTurn =
  | {
      kind: "ban";
      made: number;
      remaining: number;
      /** Bans the enemy team still has to make (the AI Opponent plays these when it is on). */
      enemyLeft: number;
    }
  | {
      kind: "pick";
      team: TeamKey;
      step: number; // 0..5 index into RANK_PICK_ORDER
      side: "first" | "second";
      count: number; // picks in this step (RANK_PICK_ORDER[step])
      left: number; // picks this team still makes in this step
      /** Maps onto the AI engine's phase: first 5 picks = 2 (early), last 5 = 4 (completion). */
      phase: 2 | 4;
    };

const other = (t: TeamKey): TeamKey => (t === "mine" ? "enemy" : "mine");
export const rankBanCount = (g: RankGame) => g.mine.bans.length + g.enemy.bans.length;
const pickCount = (g: RankGame) => g.mine.picks.filter(Boolean).length + g.enemy.picks.filter(Boolean).length;

/** null = draft complete (10 bans and 10 picks). */
export function getRankTurn(g: RankGame, first: TeamKey, skipBans = false): RankTurn | null {
  const bans = rankBanCount(g);
  if (!skipBans && bans < RANK_BANS) {
    return { kind: "ban", made: bans, remaining: RANK_BANS - bans, enemyLeft: Math.max(0, RANK_BANS_PER_TEAM - g.enemy.bans.length) };
  }
  const made = pickCount(g);
  const step = CUM.findIndex((c) => made < c);
  if (step < 0) return null;
  const firstSide = step % 2 === 0;
  return {
    kind: "pick",
    team: firstSide ? first : other(first),
    step,
    side: firstSide ? "first" : "second",
    count: RANK_PICK_ORDER[step],
    left: CUM[step] - made,
    phase: step < 3 ? 2 : 4,
  };
}

/**
 * The turn as the AI Opponent / panels know it. The AI plays the enemy team only:
 *  - ban phase: it bans while the enemy still has ban slots (phase 1 = ban-rate based; there are no picks yet). It does not wait for the user: bans are in any order.
 *  - pick phase: it acts only on the enemy's turns.
 * null = the AI has nothing to do now (enemy bans full while the user finishes theirs, or draft complete).
 */
export function rankAiTurn(t: RankTurn | null): CurrentTurn | null {
  if (!t) return null;
  if (t.kind === "ban") {
    return t.enemyLeft > 0
      ? { phase: 1, kind: "ban", side: "first", count: 1, index: RANK_BANS_PER_TEAM - t.enemyLeft, team: "enemy", left: t.enemyLeft }
      : null;
  }
  return { phase: t.phase, kind: "pick", side: t.side, count: t.count, index: t.step, team: t.team, left: t.left };
}

const used = (g: RankGame, slug: string) =>
  [...g.mine.bans, ...g.enemy.bans, ...g.mine.picks, ...g.enemy.picks].includes(slug);

/** Ban phase, hero not used yet, and (when `team` is given) that team still has ban slots (5 each). */
export function canBan(g: RankGame, first: TeamKey, slug: string, team?: TeamKey): boolean {
  if (getRankTurn(g, first)?.kind !== "ban" || used(g, slug)) return false;
  return team === undefined || g[team].bans.length < RANK_BANS_PER_TEAM;
}

export function canPick(g: RankGame, first: TeamKey, team: TeamKey, slug: string): boolean {
  const t = getRankTurn(g, first);
  return t?.kind === "pick" && t.team === team && !used(g, slug);
}
