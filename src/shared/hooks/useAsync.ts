import { useCallback, useEffect, useRef, useState } from 'react';

interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Runs `fn` whenever `deps` change, aborting the previous request.
 * `fn` receives an AbortSignal; pass `null` to skip.
 *
 * `background`: when only this value changes, refetch silently, keeping the
 * current data on screen (no loading state). Used for live refreshes.
 */
export function useAsync<T>(
  fn: ((signal: AbortSignal) => Promise<T>) | null,
  deps: unknown[],
  background?: unknown,
): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(fn));
  const [tick, setTick] = useState(0);
  const lastKey = useRef<unknown[] | null>(null);

  useEffect(() => {
    // The effect is re-created when deps change, so `fn` is the current one.
    const run = fn;
    if (!run) {
      setLoading(false);
      return;
    }
    const key = [...deps, tick];
    const silent =
      lastKey.current !== null && key.length === lastKey.current.length && key.every((d, i) => Object.is(d, lastKey.current![i]));
    lastKey.current = key;

    const ctrl = new AbortController();
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    run(ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) {
          setData(result);
          setError(null);
        }
      })
      .catch((err: Error) => {
        // A failed silent refresh keeps the data already on screen.
        if (!ctrl.signal.aborted && !silent) setError(err.message || 'Something went wrong');
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, background]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}
