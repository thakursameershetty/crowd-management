import { useEffect, useState } from 'react';

/** Current time in ms, re-rendering every `intervalMs` (aligned to the clock tick). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let id: number;
    // Nothing on screen to update while the tab is hidden: skip those ticks
    // (they would re-render clocks and "5s ago" labels nobody sees) and catch
    // up once when it is visible again.
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const onVisible = () => {
      if (!document.hidden) setNow(Date.now());
    };
    // Align to the next tick boundary so seconds/minutes flip on time.
    const align = window.setTimeout(() => {
      tick();
      id = window.setInterval(tick, intervalMs);
    }, intervalMs - (Date.now() % intervalMs));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(align);
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);

  return now;
}

const clockFormatters = new Map<string, Intl.DateTimeFormat>();

/** "21:07" or "21:07:34" in the given timezone (24-hour, like the rest of the app). */
export function formatClockIn(ts: number, tz: string, withSeconds = false): string {
  const key = `${tz}|${withSeconds}`;
  let f = clockFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      ...(withSeconds ? { second: '2-digit' } : {}),
      hourCycle: 'h23',
    });
    clockFormatters.set(key, f);
  }
  return f.format(new Date(ts));
}
