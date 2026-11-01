import { useEffect, useRef, useState } from "react";
import type { DraftGame, TeamKey } from "./series";
import type { CurrentTurn } from "./competitive";
import { actionCount, createAiGuard, draftKey, scheduleAiAction } from "./aiGuard";
import { isBackwards, type Progress } from "./aiPlan";

const THINK_MS = 600; // short beat so the user sees the opponent "think"; the decision itself is synchronous

// One memory for the lifetime of the page module: AppShell remounts the page when the rank bucket changes (key={rank}),
// and a per-instance guard would forget that the user just undid the AI's move, so the AI would replay it.
const sharedGuard = createAiGuard();

export interface UseAiOpponentArgs {
  /** Toggle AND competitive mode on. The AI always plays the enemy team; the user keeps "mine". */
  on: boolean;
  gameNumber: number;
  game: DraftGame;
  first: TeamKey;
  forfeited?: { mine: number; enemy: number };
  turn: CurrentTurn | null;
  /** Changes when a draft is started/loaded: forgets the undo memory. */
  resetKey?: number;
  /** Called only when the AI is about to act (never during render). Must read the latest data and apply the move via useDraftSession. */
  act: () => void;
}

/**
 * Drives automatic enemy turns. `thinking` = decision pending, `waiting` = paused because the user went back (undo) onto the AI's turn.
 * Arriving at an AI turn by going BACKWARDS never auto-plays: otherwise undoing the AI's first pick of a 1-2-2-1 double turn
 * (or any AI move) would make it replay straight away. `resume()` lets the AI play that turn.
 */
export function useAiOpponent(args: UseAiOpponentArgs) {
  const guard = sharedGuard;
  const latest = useRef(args);
  latest.current = args;
  const [thinking, setThinking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [tick, setTick] = useState(0);
  const prevOn = useRef(args.on);
  const prevReset = useRef(args.resetKey);
  const prevProgress = useRef<Progress | null>(null);

  const { on, gameNumber, game, first, forfeited, turn, resetKey } = args;
  const aiTurn = on && turn !== null && turn.team === "enemy";
  const key = draftKey(gameNumber, game, first, forfeited);
  const count = actionCount(game, forfeited);

  // toggling AI on/off or starting/loading a draft resets the memory; declared before the scheduler so it runs first in the same commit
  useEffect(() => {
    if (prevOn.current === on && prevReset.current === resetKey) return;
    prevOn.current = on;
    prevReset.current = resetKey;
    guard.reset();
    prevProgress.current = null;
  }, [on, resetKey, guard]);

  useEffect(() => {
    const cur = { game: gameNumber, count };
    const back = isBackwards(prevProgress.current, cur);
    prevProgress.current = cur;
    if (!aiTurn) {
      setThinking(false);
      setWaiting(false);
      return;
    }
    if (back) guard.markActed(key, count); // arrived at the AI's turn by undoing: wait for the user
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
  }, [aiTurn, key, count, gameNumber, guard, tick]);

  const resume = () => {
    guard.reset();
    setTick((t) => t + 1);
  };

  return { thinking, waiting, resume };
}
