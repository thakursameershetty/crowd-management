import { Link } from 'react-router-dom';
import type { EntryRecord } from '@/contracts';
import { formatDuration } from '@/shared/lib/format';
import { localDate, usePersonVisits, visitMinutes } from '../hooks/usePersonVisits';
import { Skeleton } from '@/shared/ui/StateViews';

/* ══ Visit history, at a glance ═════════════════════════════════════
   The bottom of a visit's details: how often this person came in the last
   7 days (a column per day) and a button to their full history page. The
   days it loads are cached, so the page opens on them at once. */

const DAYS = 7;

interface VisitHistoryProps {
  record: EntryRecord;
  siteId: string;
  tz: string;
  now: number;
}

export function VisitHistory({ record: r, siteId, tz, now }: VisitHistoryProps) {
  const today = localDate(now, tz);
  const h = usePersonVisits({ siteId, personId: r.personId, tz, end: today, count: DAYS, seed: r });
  const loading = h.pending === DAYS;

  // oldest to today
  const perDay = h.days.map((d) => h.visits.filter((v) => localDate(v.entryUtc, tz) === d).length).reverse();
  const max = Math.max(1, ...perDay);
  const total = h.visits.reduce((s, v) => s + visitMinutes(v, now), 0);
  const dayLetter = (i: number) =>
    i === DAYS - 1 ? 'T' : new Date(`${h.days[DAYS - 1 - i]}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'narrow', timeZone: 'UTC' });

  return (
    <section className="vh" aria-label="Visit history">
      <div className="vh__glance">
        <div className="vh__text">
          <span className="vh__title">Last 7 days</span>
          {loading ? (
            <Skeleton height={12} width={150} />
          ) : (
            <span className="vh__summary">
              <strong>{h.visits.length}</strong> {h.visits.length === 1 ? 'visit' : 'visits'} · {formatDuration(total).replace(/ \d+s$/, '')} inside
              {h.pending > 0 && <span className="muted"> · loading…</span>}
            </span>
          )}
        </div>
        <div className="vh__spark" aria-hidden>
          {perDay.map((n, i) => (
            <span key={i} className={`vh__col ${i === DAYS - 1 ? 'is-today' : ''} ${h.logs[DAYS - 1 - i] == null ? 'is-waiting' : ''}`}>
              <i style={{ height: n ? `${Math.max(14, (n / max) * 100)}%` : 0 }} />
              <b>{dayLetter(i)}</b>
            </span>
          ))}
        </div>
      </div>
      <Link className="btn btn--ghost btn--sm btn--block vh__open" to={`/entries/person/${r.personId}?site=${siteId}`} state={{ record: r, fromLog: true }}>
        View full visit history
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </Link>
    </section>
  );
}
