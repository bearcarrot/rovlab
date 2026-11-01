import { useEffect, useRef, useState } from "react";
import type { DraftGame, TeamKey } from "./series";
import type { CurrentTurn } from "./competitive";
import { actionCount, createAiGuard, draftKey, scheduleAiAction } from "./aiGuard";

const THINK_MS = 600; // short beat so the user sees the opponent "think"; the decision itself is synchronous

export interface UseAiOpponentArgs {
  /** Toggle AND competitive mode on. The AI always plays the enemy team; the user keeps "mine". */
  on: boolean;
  gameNumber: number;
  game: DraftGame;
  first: TeamKey;
  forfeited?: { mine: number; enemy: number };
  turn: CurrentTurn | null;
  /** Called only when the AI is about to act (never during render). Must read the latest data and apply the move via useDraftSession. */
  act: () => void;
}

/** Drives automatic enemy turns. `thinking` = decision pending, `waiting` = paused after an undo of the AI's own move. */
export function useAiOpponent(args: UseAiOpponentArgs) {
  const guardRef = useRef<ReturnType<typeof createAiGuard>>();
  if (!guardRef.current) guardRef.current = createAiGuard();
  const guard = guardRef.current;
  const latest = useRef(args);
  latest.current = args;
  const [thinking, setThinking] = useState(false);
  const [waiting, setWaiting] = useState(false);

  const { on, gameNumber, game, first, forfeited, turn } = args;
  const aiTurn = on && turn !== null && turn.team === "enemy";
  const key = draftKey(gameNumber, game, first, forfeited);
  const count = actionCount(game, forfeited);

  // toggling resets the memory; declared before the scheduler so a fresh ON re-evaluates the current turn
  useEffect(() => {
    guard.reset();
  }, [on, guard]);

  useEffect(() => {
    if (!aiTurn) {
      setThinking(false);
      setWaiting(false);
      return;
    }
    if (!guard.canAct(key, count)) {
      setThinking(false);
      setWaiting(true);
      return;
    }
    setWaiting(false);
    setThinking(true);
    const cancel = scheduleAiAction({
      guard,
      key,
      count,
      delayMs: THINK_MS,
      fresh: () => {
        const a = latest.current;
        return { key: draftKey(a.gameNumber, a.game, a.first, a.forfeited), aiTurn: a.on && a.turn !== null && a.turn.team === "enemy" };
      },
      run: () => {
        latest.current.act();
        setThinking(false);
      },
    });
    return cancel;
  }, [aiTurn, key, count, guard]);

  return { thinking, waiting };
}
