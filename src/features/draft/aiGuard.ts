// Duplicate-action guard + scheduler for the AI Opponent. Pure (no React) so StrictMode / rapid-change behaviour is
// unit-testable with fake timers. The React hook only wires these into useEffect.
//
// Rules:
//  - The AI acts at most once per exact draft state (`key`).
//  - Undoing the AI's move returns to the same key with the same action count: the AI waits (no undo/redo fight).
//  - Going back FURTHER (fewer actions than when the AI last acted) clears the memory, so re-playing the same
//    user move lets the AI answer again.
//  - Toggling the AI off/on calls reset().

export interface AiGuard {
  canAct(key: string, count: number): boolean;
  markActed(key: string, count: number): void;
  reset(): void;
}

export function createAiGuard(): AiGuard {
  let last: { key: string; count: number } | null = null;
  return {
    canAct(key, count) {
      if (last && count < last.count) last = null;
      return !last || last.key !== key;
    },
    markActed(key, count) {
      last = { key, count };
    },
    reset() {
      last = null;
    },
  };
}

type TeamDraftLike = { bans: readonly string[]; picks: readonly (string | null)[] };
type GameLike = { mine: TeamDraftLike; enemy: TeamDraftLike };

/** Identity of a draft state as far as the AI is concerned (game, bans/picks of both teams, who is first, timed-out bans). */
export function draftKey(gameNumber: number, g: GameLike, first: string, forfeited?: { mine: number; enemy: number }): string {
  const t = (x: TeamDraftLike) => `${x.bans.join(",")}/${x.picks.map((p) => p ?? "-").join(",")}`;
  return `${gameNumber}|${first}|${forfeited?.mine ?? 0}.${forfeited?.enemy ?? 0}|${t(g.mine)}|${t(g.enemy)}`;
}

/** Total bans + picks made so far (+ timed-out bans): grows with every action, shrinks on undo. */
export function actionCount(g: GameLike, forfeited?: { mine: number; enemy: number }): number {
  const n = (x: TeamDraftLike) => x.bans.length + x.picks.filter(Boolean).length;
  return n(g.mine) + n(g.enemy) + (forfeited?.mine ?? 0) + (forfeited?.enemy ?? 0);
}

/**
 * Schedule one AI action for state `key`. Returns a cancel function (use it as the useEffect cleanup).
 * At fire time the state is re-read through `fresh()`: if it moved on (rapid clicks, undo, game switch, AI turned off)
 * nothing runs. The guard is only marked when the action actually runs, so a cancelled StrictMode first effect
 * never blocks the real one, and a leaked duplicate timer can never act twice.
 */
export function scheduleAiAction(o: {
  guard: AiGuard;
  key: string;
  count: number;
  delayMs: number;
  fresh: () => { key: string; aiTurn: boolean };
  run: () => void;
}): () => void {
  const t = setTimeout(() => {
    const f = o.fresh();
    if (!f.aiTurn || f.key !== o.key || !o.guard.canAct(o.key, o.count)) return;
    o.guard.markActed(o.key, o.count);
    o.run();
  }, o.delayMs);
  return () => clearTimeout(t);
}
