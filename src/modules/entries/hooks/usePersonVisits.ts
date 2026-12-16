import { useEffect, useMemo, useState } from 'react';
import { entriesApi } from '../services/entries-api';
import type { EntriesResponse, EntryRecord } from '@/contracts';
import { addDays, zonedMidnight } from '@/shared/lib/time';

/* ══ One person's visits, over a run of days ═══════════════════════
   The API can't look a person up: it only pages through a time window. So
   this reads the visitor log one day at a time, newest first, and keeps this
   person's visits. A few days are asked for at once (the server answers
   requests roughly in turn, so many at once only makes each wait). A day on
   which the site logged no one at all means the records start after it, so
   older days are marked empty without asking. Days are cached for a minute
   (past days for the session): the details popover and the history page
   share them, so opening one after the other is instant. */

const PAGE = 10_000;
const FRESH_MS = 60_000;
const BATCH = 3;
const cache = new Map<string, { at: number; promise: Promise<EntriesResponse> }>();

/** YYYY-MM-DD of instant `t` in `tz`. */
export const localDate = (t: number, tz: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

function dayLog(siteId: string, date: string, tz: string, today: string): Promise<EntriesResponse> {
  const key = `${siteId}|${date}`;
  const hit = cache.get(key);
  if (hit && (date < today || Date.now() - hit.at < FRESH_MS)) return hit.promise;
  const fromUtc = zonedMidnight(date, tz);
  const toUtc = Math.min(zonedMidnight(addDays(date, 1), tz), Date.now());
  const promise = entriesApi.entries({ siteId, fromUtc, toUtc, pageSize: PAGE, pageNumber: 1 });
  cache.set(key, { at: Date.now(), promise });
  // a failed day is not kept, so the next try asks again
  promise.catch(() => cache.delete(key));
  return promise;
}

export interface PersonVisits {
  /** The days asked for, newest first. */
  days: string[];
  /** Per day (same order): this person's visits, or null while it loads. */
  logs: (EntryRecord[] | null)[];
  /** All the visits so far, newest first. */
  visits: EntryRecord[];
  /** Days still loading. */
  pending: number;
  /** Something has arrived (any day, or the seed visit). */
  ready: boolean;
  /** The day the site's records start, when the run reached it. */
  recordsFrom: string | null;
  error: string | null;
  retry: () => void;
}

interface Options {
  siteId: string;
  personId: string;
  tz: string;
  /** The newest day (YYYY-MM-DD, site time). */
  end: string;
  /** How many days back, `end` included. */
  count: number;
  /** A visit already in hand (the one clicked), shown from the start. */
  seed?: EntryRecord;
}

export function usePersonVisits({ siteId, personId, tz, end, count, seed }: Options): PersonVisits {
  const days = useMemo(() => Array.from({ length: count }, (_, i) => addDays(end, -i)), [end, count]);
  const [logs, setLogs] = useState<(EntryRecord[] | null)[]>(() => days.map(() => null));
  const [recordsFrom, setRecordsFrom] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setLogs(days.map(() => null));
    setRecordsFrom(null);
    setError(null);
    const today = localDate(Date.now(), tz);
    (async () => {
      for (let i = 0; i < days.length; i += BATCH) {
        const batch = days.slice(i, i + BATCH);
        let results: EntriesResponse[];
        try {
          results = await Promise.all(batch.map((d) => dayLog(siteId, d, tz, today)));
        } catch (e) {
          if (live) setError(e instanceof Error ? e.message : 'Request failed');
          return;
        }
        if (!live) return;
        // the newest past day on which the site logged no one: records start after it
        const emptyAt = results.findIndex((res, k) => res.records.length === 0 && batch[k] < today);
        const stop = emptyAt >= 0 ? i + emptyAt : -1;
        setLogs((prev) =>
          prev.map((x, k) => {
            if (k >= i && k < i + batch.length && (stop < 0 || k <= stop)) return results[k - i].records.filter((v) => v.personId === personId);
            if (stop >= 0 && k > stop) return [];
            return x;
          }),
        );
        if (stop >= 0) {
          setRecordsFrom(addDays(days[stop], 1));
          return;
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [siteId, personId, tz, days, attempt]);

  const visits = useMemo(() => {
    // the same visit can sit in two days' windows when it spans midnight
    const merged = new Map<number, EntryRecord>(seed && seed.personId === personId ? [[seed.entryUtc, seed]] : []);
    for (const l of logs) for (const v of l ?? []) merged.set(v.entryUtc, v);
    return [...merged.values()].sort((a, b) => b.entryUtc - a.entryUtc);
  }, [logs, seed, personId]);

  const pending = logs.filter((l) => l == null).length;
  return {
    days,
    logs,
    visits,
    pending,
    ready: pending < days.length || !!seed,
    recordsFrom,
    error,
    retry: () => setAttempt((a) => a + 1),
  };
}

/** Minutes a visit has lasted (so far, if still inside). */
export const visitMinutes = (v: EntryRecord, now: number) =>
  v.exitUtc == null ? Math.max(0, (now - v.entryUtc) / 60_000) : (v.dwellMinutes ?? 0);
