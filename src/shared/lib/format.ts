const numberFmt = new Intl.NumberFormat('en-US');

export const formatNumber = (n: number) => numberFmt.format(Math.round(n));

/** 75.5 -> "1h 15m", 4.2 -> "4m 12s". */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || Number.isNaN(minutes)) return '—';
  if (minutes < 1) return `${Math.round(minutes * 60)}s`;
  if (minutes < 60) {
    const m = Math.floor(minutes);
    const s = Math.round((minutes - m) * 60);
    return s ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** Percent change from `prev` to `curr`, or null when not meaningful. */
export function percentChange(curr: number, prev: number): number | null {
  if (!prev) return curr ? null : 0;
  return ((curr - prev) / prev) * 100;
}

/** "13/12/2026 15:00:00" -> "15:00" (API bucket labels are site-local). */
export const bucketHour = (local: string) => local.split(' ')[1]?.slice(0, 5) ?? local;

/** "30/10/2026 19:36:04" -> "30 Oct 2026, 19:36". */
export function formatLocal(local: string | null): string {
  if (!local) return '—';
  const [date, time] = local.split(' ');
  const [d, m, y] = date.split('/').map(Number);
  if (!d || !m || !y) return local;
  const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  return `${d} ${month} ${y}, ${time?.slice(0, 5) ?? ''}`;
}

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const shortDate = (d: string, withYear: boolean) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

/** "Today", "Yesterday" or "Fri, 30 Oct 2026" relative to `today` (YYYY-MM-DD). */
export function formatDayLabel(date: string, today: string): string {
  if (date === today) return 'Today';
  const y = new Date(`${today}T00:00:00Z`);
  y.setUTCDate(y.getUTCDate() - 1);
  if (date === y.toISOString().slice(0, 10)) return 'Yesterday';
  return shortDate(date, date.slice(0, 4) !== today.slice(0, 4));
}

/** "Mon, 14 Dec" style label for a YYYY-MM-DD date. */
export const formatShortDate = (date: string) => shortDate(date, false);

/** Minutes since midnight -> "HH:MM". 1440 -> "24:00". */
export const formatClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Splits a duration into number/unit parts for "1h 05m" style rendering. */
export function durationParts(minutes: number | null | undefined): { value: string; unit: string }[] {
  if (minutes == null || Number.isNaN(minutes)) return [];
  if (minutes < 60) {
    const m = Math.floor(minutes);
    const s = Math.round((minutes - m) * 60);
    return s && m < 10 ? [{ value: String(m), unit: 'm' }, { value: String(s).padStart(2, '0'), unit: 's' }] : [{ value: String(Math.round(minutes)), unit: 'min' }];
  }
  return [
    { value: String(Math.floor(minutes / 60)), unit: 'h' },
    { value: String(Math.round(minutes % 60)).padStart(2, '0'), unit: 'm' },
  ];
}

/** "12s ago", "4m ago", "2h ago". */
export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

/** "Dubai Mall HIGH Zone" -> "High security" style short zone label. */
export const zoneShortName = (zoneName: string, siteName: string) =>
  zoneName.replace(`${siteName} `, '').replace(/\bzone\b/i, 'Zone').replace(/^(HIGH|MEDIUM|LOW)\b/, (m) => capitalize(m.toLowerCase()));

/** "Asia/Dubai" -> "GMT+4", "Asia/Kolkata" -> "GMT+5:30" (short and consistent). */
export function gmtOffset(tz: string, at = Date.now()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(new Date(at))
      .find((p) => p.type === 'timeZoneName');
    return part?.value ?? tz;
  } catch {
    return tz;
  }
}
