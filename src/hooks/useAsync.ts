import { useEffect, useRef, useState } from "react";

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
      .catch((err) => !cancelled && setState({ status: "error", message: err?.message ?? "เกิดข้อผิดพลาด" }));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  return { ...state, refetch: () => setTick((t) => t + 1) } as AsyncState<T> & { refetch: () => void };
}
