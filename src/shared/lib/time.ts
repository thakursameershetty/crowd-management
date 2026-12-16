/**
 * Timezone helpers. "Today" must be computed in the *site's* timezone
 * (e.g. Asia/Dubai), not the browser's, so day boundaries match the backend.
 */

const DAY_MS = 86_400_000;

/** Offset (ms) of `tz` from UTC at instant `ts`. */
function tzOffset(ts: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(ts));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(ts / 1000) * 1000;
}

/** UTC ms for 00:00 of `date` (YYYY-MM-DD) in timezone `tz`. DST-safe. */
export function zonedMidnight(date: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - tzOffset(guess, tz);
  return guess - tzOffset(first, tz);
}

/** Today's date (YYYY-MM-DD) in timezone `tz`. */
export function todayIn(tz: string, now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(now));
}

/** Shift a YYYY-MM-DD string by `days`. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

export interface DayWindow {
  fromUtc: number;
  toUtc: number;
}

/**
 * Window for the selected day plus the matching comparison window on the
 * previous day. For today (a partial day) we compare against the *same elapsed
 * time* yesterday, so "busier than yesterday" is a fair comparison.
 */
export function dayWindows(date: string, tz: string, now = Date.now()) {
  const start = zonedMidnight(date, tz);
  const end = zonedMidnight(addDays(date, 1), tz);
  const current: DayWindow = { fromUtc: start, toUtc: Math.min(end, now) };

  const prevStart = zonedMidnight(addDays(date, -1), tz);
  const elapsed = current.toUtc - current.fromUtc;
  const previous: DayWindow = { fromUtc: prevStart, toUtc: Math.min(prevStart + elapsed, start) };

  return { current, previous, isToday: date === todayIn(tz, now), isFuture: start > now };
}

/**
 * Window on the day `daysBack` days before `date`, covering the same elapsed
 * time as `current` (so a partial "today" is compared like-for-like).
 */
export function comparisonWindow(date: string, tz: string, current: DayWindow, daysBack: number): DayWindow {
  const start = zonedMidnight(addDays(date, -daysBack), tz);
  const end = zonedMidnight(addDays(date, -daysBack + 1), tz);
  return { fromUtc: start, toUtc: Math.min(start + (current.toUtc - current.fromUtc), end) };
}
