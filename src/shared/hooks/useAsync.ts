import { useCallback, useEffect, useRef, useState } from 'react';

/* The last result of each request, by key, kept in memory for this session:
   coming back to a page (or switching back to a site or day) shows what was
   loaded last time at once and refreshes it in the background, instead of
   skeletons and a full wait on a slow API. Bounded; oldest entries go first. */
const cache = new Map<string, unknown>();
const CACHE_MAX = 150;
function remember(key: string, value: unknown) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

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
 *
 * `cacheKey`: names the request (site, day…). With a result remembered under
 * it, that shows at once and the request refreshes it silently. The refresh
 * button (`reload`) always does a full reload.
 */
export function useAsync<T>(
  fn: ((signal: AbortSignal) => Promise<T>) | null,
  deps: unknown[],
  background?: unknown,
  cacheKey?: string | null,
): AsyncState<T> {
  const remembered = cacheKey ? (cache.get(cacheKey) as T | undefined) : undefined;
  const [data, setData] = useState<T | null>(remembered ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(fn) && remembered === undefined);
  const [tick, setTick] = useState(0);
  const lastKey = useRef<unknown[] | null>(null);
  const lastTick = useRef(0);

  useEffect(() => {
    // The effect is re-created when deps change, so `fn` is the current one.
    const run = fn;
    if (!run) {
      setLoading(false);
      return;
    }
    const key = [...deps, tick];
    const sameDeps =
      lastKey.current !== null && key.length === lastKey.current.length && key.every((d, i) => Object.is(d, lastKey.current![i]));
    lastKey.current = key;
    const reloading = tick !== lastTick.current;
    lastTick.current = tick;
    // a remembered result for these deps: show it now, refresh it quietly (not on a manual reload)
    const hit = !sameDeps && !reloading && cacheKey ? (cache.get(cacheKey) as T | undefined) : undefined;
    const silent = sameDeps || hit !== undefined;

    const ctrl = new AbortController();
    if (hit !== undefined) {
      setData(hit);
      setError(null);
      setLoading(false);
    } else if (!silent) {
      setLoading(true);
      setError(null);
    }
    run(ctrl.signal)
      .then((result) => {
        if (cacheKey) remember(cacheKey, result);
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
