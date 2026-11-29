import { useCallback, useEffect, useRef, useState } from "react";
import { t as tr } from "@/i18n";

type AsyncState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: T };

// Small shared hook so every page follows the same loading/error/success pattern
// instead of re-implementing fetch state each time.
export function useAsync<T>(
  fn: () => Promise<T>,
  deps: unknown[] = [],
  options: { keepPreviousDataOnRefetch?: boolean } = {},
): AsyncState<T> & { refetch: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });
  const [tick, setTick] = useState(0);
  const previousDeps = useRef<unknown[] | null>(null);
  const previousTick = useRef(tick);
  // refetch must keep the SAME identity across renders: callers put it in useCallback/useEffect dependency lists
  // (e.g. HeroCombos' retry -> onData -> parent setState). A new function every render made that effect re-run on every
  // render, which re-rendered the parent, which re-ran the effect: an endless render loop that froze Hero Detail
  // once the Combo section mounted after scrolling down.
  const refetch = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const depsChanged =
      previousDeps.current === null ||
      deps.length !== previousDeps.current.length ||
      deps.some((dep, index) => !Object.is(dep, previousDeps.current?.[index]));
    const isRefetch = !depsChanged && tick !== previousTick.current;
    previousDeps.current = [...deps];
    previousTick.current = tick;

    let cancelled = false;
    if (!(options.keepPreviousDataOnRefetch && isRefetch)) {
      setState({ status: "loading" });
    }
    fn()
      .then((data) => !cancelled && setState({ status: "success", data }))
      .catch((err) => !cancelled && setState({ status: "error", message: err?.message ?? tr("เกิดข้อผิดพลาด") }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return { ...state, refetch } as AsyncState<T> & { refetch: () => void };
}
