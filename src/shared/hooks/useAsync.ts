import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/* The last result of each request, by key. Coming back to a page (or switching
   back to a site or day) shows what was loaded last time at once and refreshes
   it in the background, instead of skeletons and a full wait on a slow API.

   Two layers: memory for this tab (bounded; oldest go first), and the browser's
   storage so that a page refresh or a new visit starts from the last results
   too. Stored results belong to one account and data source (the scope, set by
   the app once signed in; nothing is stored without one), expire after a day,
   and are all wiped on sign-out. Very large ones (a whole day of visits on a
   busy site) stay in memory only. The stored layer can be turned off (Profile:
   "Show saved data first"); memory for this tab stays either way. */
const cache = new Map<string, unknown>();
const CACHE_MAX = 150;
const STORE_PREFIX = 'cms.cache:';
const STORE_TTL = 24 * 60 * 60_000;
const STORE_ITEM_MAX = 1_000_000; // characters
const STORE_COUNT_MAX = 60;
let scope: string | null = null;
const PREF_KEY = 'cms.savedData';

/** Whether results are kept in the browser's storage (on unless turned off). */
export function savedDataEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) !== 'off';
  } catch {
    return false;
  }
}

/** Turn the stored layer on or off; off also deletes what is stored. */
export function setSavedDataEnabled(on: boolean) {
  try {
    if (on) localStorage.removeItem(PREF_KEY);
    else localStorage.setItem(PREF_KEY, 'off');
  } catch {
    /* storage blocked: nothing to remember the choice in */
  }
  if (!on) clearSavedData();
  emit();
}

/** Delete every stored result (memory for this tab is kept). */
export function clearSavedData() {
  for (const k of storedKeys()) localStorage.removeItem(k);
  restored.clear();
  emit();
}

/** What is stored now: how many results, roughly how big, and when the oldest was saved. */
export function savedDataInfo(): { count: number; bytes: number; oldest: number | null } {
  let count = 0, bytes = 0, oldest: number | null = null;
  for (const k of storedKeys()) {
    const raw = localStorage.getItem(k) ?? '';
    const t = Number(raw.slice(5, 18));
    count++;
    bytes += (k.length + raw.length) * 2; // UTF-16
    if (t && (oldest === null || t < oldest)) oldest = t;
  }
  return { count, bytes, oldest };
}

/* Results shown from storage whose fresh copy is still on its way: while any
   are, the app says so (the header's "Updating" pill). */
const restored = new Set<string>();
let updating = 0;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
/** True while saved results are on screen and their fresh copies are loading. */
export function useSavedDataUpdating(): boolean {
  return useSyncExternalStore(subscribe, () => updating > 0);
}
/** Re-renders when the saved-data setting or store changes (for the settings card). */
export function useSavedDataVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => subscribe(() => setV((n) => n + 1)), []);
  return v;
}

/** Whose results these are (e.g. data source + account). Call before the first request. */
export function setAsyncCacheScope(next: string | null) {
  if (next === scope) return;
  scope = next;
  cache.clear();
  if (next) prune(0);
}

/** Forget every remembered result, in memory and stored (on sign-out). */
export function clearAsyncCache() {
  cache.clear();
  scope = null;
  clearSavedData();
}

function storedKeys(): string[] {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(STORE_PREFIX)) keys.push(k);
    }
    return keys;
  } catch {
    return [];
  }
}

/** Drop expired entries, then the oldest until at most `keep` are left. */
function prune(room: number) {
  const now = Date.now();
  const live: { k: string; t: number }[] = [];
  for (const k of storedKeys()) {
    const t = Number(localStorage.getItem(k)?.slice(5, 18)); // '{"t":1234567890123,'
    if (!t || now - t > STORE_TTL) localStorage.removeItem(k);
    else live.push({ k, t });
  }
  live.sort((a, b) => a.t - b.t);
  while (live.length > STORE_COUNT_MAX - room) localStorage.removeItem(live.shift()!.k);
}

function recall(key: string): unknown {
  if (cache.has(key)) return cache.get(key);
  if (!scope || !savedDataEnabled()) return undefined;
  try {
    const raw = localStorage.getItem(STORE_PREFIX + scope + '|' + key);
    if (!raw) return undefined;
    const { t, v } = JSON.parse(raw) as { t: number; v: unknown };
    if (Date.now() - t > STORE_TTL) return undefined;
    cache.set(key, v);
    restored.add(key);
    return v;
  } catch {
    return undefined;
  }
}

function remember(key: string, value: unknown) {
  cache.delete(key);
  cache.set(key, value);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  if (!scope || !savedDataEnabled()) return;
  const storeKey = STORE_PREFIX + scope + '|' + key;
  try {
    const raw = `{"t":${Date.now()},"v":${JSON.stringify(value)}}`;
    if (raw.length > STORE_ITEM_MAX) {
      localStorage.removeItem(storeKey);
      return;
    }
    try {
      localStorage.setItem(storeKey, raw);
    } catch {
      // storage full: make room (half the entries) and try once more
      prune(STORE_COUNT_MAX / 2);
      localStorage.setItem(storeKey, raw);
    }
    if (Math.random() < 0.1) prune(0);
  } catch {
    /* storage blocked or still full: memory only */
  }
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
  const remembered = cacheKey ? (recall(cacheKey) as T | undefined) : undefined;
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
    const hit = !sameDeps && !reloading && cacheKey ? (recall(cacheKey) as T | undefined) : undefined;
    const silent = sameDeps || hit !== undefined;

    const ctrl = new AbortController();
    // a result from storage is on screen: count it as updating until its fresh copy
    // lands (also when the request restarts first, e.g. a quiet live refresh)
    let counted = !!cacheKey && restored.has(cacheKey);
    const uncount = () => {
      if (!counted) return;
      counted = false;
      updating--;
      emit();
    };
    if (counted) {
      updating++;
      emit();
    }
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
        if (cacheKey) {
          restored.delete(cacheKey);
          remember(cacheKey, result);
        }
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
        uncount();
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => {
      uncount();
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, background]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}
