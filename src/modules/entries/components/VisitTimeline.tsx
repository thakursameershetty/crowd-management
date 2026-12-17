import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { EntryRecord } from '@/contracts';
import { formatDuration, zoneShortName } from '@/shared/lib/format';
import { formatClockIn } from '@/shared/hooks/useNow';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { Skeleton } from '@/shared/ui/StateViews';
import { VisitDetails } from './VisitDetails';

/* ══ Visit timeline ═════════════════════════════════════════════════
   The visitor log as a calendar's day view: one row per PERSON, with a bar
   for each of their visits, coloured by the zone's security level. People
   come back several times a day (and move between zones), so this shows a
   person's whole day on one line. Anyone still inside runs on to a "now"
   line. Every bar opens that visit's details.

   The time axis zooms to the visits on screen and ticks on round times in
   the venue's timezone, whatever the viewer's own timezone is. */

/** One person's visits in the window, oldest first. */
export interface PersonDay {
  personId: string;
  personName: string;
  gender: string;
  visits: EntryRecord[];
}

/** Groups visits by person, keeping the order of each person's latest visit. */
export function groupByPerson(records: EntryRecord[]): PersonDay[] {
  const map = new Map<string, PersonDay>();
  for (const r of records) {
    let g = map.get(r.personId);
    if (!g) map.set(r.personId, (g = { personId: r.personId, personName: r.personName, gender: r.gender, visits: [] }));
    g.visits.push(r);
  }
  for (const g of map.values()) g.visits.sort((a, b) => a.entryUtc - b.entryUtc);
  return [...map.values()];
}

/** Tick steps to choose from, in minutes. */
// minutes per tick, up to whole days (a custom period can span weeks)
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080];
/** Aim for a tick about this often, in px. */
const TICK_PX = 90;
/** A bar needs this many px to carry a label inside. */
const LABEL_PX = 118;
/** In a row of several visits: full label from this width, just the duration from SHORT_PX. */
const FULL_PX = 172;
const SHORT_PX = 46;

/** Offset of `tz` from UTC at instant `t`, in ms (handles DST). */
const offsetCache = new Map<string, Intl.DateTimeFormat>();
function tzOffset(t: number, tz: string) {
  let f = offsetCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    offsetCache.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}
/** Round `t` down / up to a multiple of `stepMs` in venue-local time. */
const floorLocal = (t: number, stepMs: number, tz: string) => {
  const off = tzOffset(t, tz);
  return Math.floor((t + off) / stepMs) * stepMs - off;
};
const ceilLocal = (t: number, stepMs: number, tz: string) => {
  const off = tzOffset(t, tz);
  return Math.ceil((t + off) / stepMs) * stepMs - off;
};

interface VisitTimelineProps {
  people: PersonDay[];
  siteId: string;
  siteName: string;
  tz: string;
  /** Where an open visit's bar ends: now, or the end of the window for a past day. */
  openEnd: number;
  /** Draw the "now" line (the window is live). */
  showNow: boolean;
  loading: boolean;
  stale: boolean;
  /** Renders a name with the search match marked (plain text when not searching). */
  renderName?: (name: string) => ReactNode;
}

const initial = (name: string) => name.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, '')[0] ?? '?';
const keyOf = (r: EntryRecord) => `${r.personId}-${r.entryUtc}`;

export function VisitTimeline({ people, siteId, siteName, tz, openEnd, showNow, loading, stale, renderName = (n) => n }: VisitTimelineProps) {
  const [trackRef, { width: trackW }] = useElementSize<HTMLDivElement>();
  // the visit whose details are open, and the bar it opened from
  const [open, setOpen] = useState<{ key: string; bar: HTMLElement } | null>(null);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(null), []);

  const visits = useMemo(() => people.flatMap((p) => p.visits), [people]);

  /* ── the axis: the visits' span, rounded out to whole ticks ── */
  const axis = useMemo(() => {
    if (!visits.length) return null;
    const start = Math.min(...visits.map((r) => r.entryUtc));
    const end = Math.max(...visits.map((r) => r.exitUtc ?? openEnd), showNow ? openEnd : 0);
    const span = Math.max(end - start, 60_000);
    const want = Math.max(2, Math.floor((trackW || 600) / TICK_PX));
    const stepMin = STEPS.find((m) => span / 60_000 / m <= want) ?? STEPS.at(-1)!;
    const step = stepMin * 60_000;
    const from = floorLocal(start, step, tz);
    const to = Math.max(ceilLocal(end, step, tz), from + step);
    const ticks: number[] = [];
    for (let t = from; t <= to + 1; t += step) ticks.push(t);
    return { from, to, ticks };
  }, [visits, openEnd, showNow, trackW, tz]);

  const pct = (t: number) => (axis ? ((t - axis.from) / (axis.to - axis.from)) * 100 : 0);
  /* ticks: times on a one-day axis; when the axis crosses midnight, midnights
     show the day instead ("Wed 16") */
  const dayOf = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: tz });
  const multiDay = !!axis && dayOf(axis.from) !== dayOf(axis.to - 1);
  const tickLabel = (t: number) => {
    const hm = formatClockIn(t, tz);
    if (!multiDay || hm !== '00:00') return hm;
    const wd = new Date(t).toLocaleDateString('en-US', { weekday: 'short', timeZone: tz });
    const d = new Date(t).toLocaleDateString('en-US', { day: 'numeric', timeZone: tz });
    return `${wd} ${d}`;
  };

  if (loading && !people.length) {
    return (
      <div className="vt" aria-busy>
        <div className="vt__head" aria-hidden>
          <span className="vt__name-col">Visitor</span>
          <div className="vt__track" />
        </div>
        <div className="vt__body">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="vt__row">
              <div className="vt__name-col vt__who">
                <Skeleton height={28} width={28} radius={99} />
                <Skeleton height={12} width="60%" />
              </div>
              <div className="vt__track">
                {[0, 1, 2].map((k) => (
                  <span key={k} className="vt__bar-skel" style={{ left: `${8 + k * 28 + ((i * 7) % 12)}%`, width: `${6 + ((i + k * 3) % 4) * 3}%` }}>
                    <Skeleton height={22} radius={8} />
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (!axis) return null;

  const nowPct = showNow ? pct(openEnd) : null;
  const nowVisible = nowPct != null && nowPct >= 0 && nowPct <= 100;
  const openVisit = open ? visits.find((r) => keyOf(r) === open.key) : undefined;
  const openPerson = openVisit ? people.find((p) => p.personId === openVisit.personId) : undefined;

  return (
    // --vt-ticks: tick intervals, for the hour lines drawn on each row's rail on phones
    <div ref={setBox} className="vt" aria-busy={loading} style={{ ['--vt-ticks' as string]: Math.max(1, axis.ticks.length - 1) }}>
      {/* sticky time axis */}
      <div className="vt__head">
        <span className="vt__name-col">Visitor</span>
        <div ref={trackRef} className="vt__track vt__ticks" aria-hidden>
          {axis.ticks.map((t, i) => (
            <span
              key={t}
              className="vt__tick"
              style={{ left: `${pct(t)}%` }}
              data-edge={i === 0 ? 'start' : i === axis.ticks.length - 1 ? 'end' : undefined}
              // the axis carries a "Now" pill: a tick label right under it steps aside
              data-near-now={nowVisible && (trackW ? (Math.abs(pct(t) - nowPct!) / 100) * trackW < 52 : Math.abs(pct(t) - nowPct!) < 9) ? '' : undefined}
            >
              {tickLabel(t)}
            </span>
          ))}
          {nowVisible && (
            <b className="vt__now-tick" style={{ left: `${nowPct}%` }}>
              Now
            </b>
          )}
        </div>
      </div>

      <div className="vt__body">
        {/* grid lines and the now line, behind every row */}
        <div className="vt__grid" aria-hidden>
          {axis.ticks.map((t) => (
            <i key={t} style={{ left: `${pct(t)}%` }} />
          ))}
          {nowVisible && (
            <b className="vt__now" style={{ left: `${nowPct}%` }}>
              <span>Now</span>
            </b>
          )}
        </div>

        <ul className={`vt__rows ${stale ? 'is-stale' : ''}`}>
          {people.map((p, i) => {
            const insideNow = p.visits.some((v) => v.exitUtc == null);
            const minutes = p.visits.reduce((sum, v) => sum + (v.exitUtc == null ? Math.max(0, (openEnd - v.entryUtc) / 60_000) : (v.dwellMinutes ?? 0)), 0);
            const summary = `${p.visits.length} ${p.visits.length === 1 ? 'visit' : 'visits'} · ${formatDuration(minutes)}`;
            const single = p.visits.length === 1;
            const last = p.visits.at(-1)!;
            const lastSeen = last.exitUtc == null ? `since ${formatClockIn(last.entryUtc, tz)}` : `left ${formatClockIn(last.exitUtc, tz)}`;
            return (
              <li key={p.personId} className={`vt__row ${openVisit?.personId === p.personId ? 'is-open' : ''}`} style={{ ['--r' as string]: Math.min(i, 12) }}>
                <div className="vt__name-col vt__who">
                  <span className={`avatar avatar--${p.gender}`} aria-hidden>
                    {initial(p.personName)}
                  </span>
                  <span className="vt__who-text">
                    <span className="vt__who-name">{renderName(p.personName)}</span>
                    <span className="vt__who-sub">
                      {insideNow && <span className="vt__inside-dot" aria-hidden title="Inside now" />}
                      {summary}
                      {/* phones: when, in words, since short visits are slivers on a whole-day rail */}
                      <span className="vt__who-time">· {lastSeen}</span>
                    </span>
                  </span>
                </div>
                <div className="vt__track">
                  {/* phones: each row's rail carries its own short "now" mark (no line through the names) */}
                  {nowVisible && <i className="vt__track-now" style={{ left: `${nowPct}%` }} aria-hidden />}
                  {p.visits.map((r, n) => {
                    const inside = r.exitUtc == null;
                    const end = r.exitUtc ?? openEnd;
                    const left = pct(r.entryUtc);
                    const width = Math.max(pct(end) - left, 0);
                    const barPx = (width / 100) * trackW;
                    const timeText = inside ? `since ${formatClockIn(r.entryUtc, tz)}` : `${formatClockIn(r.entryUtc, tz)} – ${formatClockIn(end, tz)}`;
                    const durText = inside ? 'still inside' : formatDuration(r.dwellMinutes);
                    // a lone visit may label beside its bar; several share the line, so they
                    // label inside only: the full times when wide, else just the duration
                    const place = single
                      ? barPx >= LABEL_PX
                        ? 'in'
                        : ((100 - left - width) / 100) * trackW >= LABEL_PX
                          ? 'after'
                          : 'before'
                      : barPx >= SHORT_PX
                        ? 'in'
                        : 'none';
                    const short = !single && barPx < FULL_PX;
                    const zone = zoneShortName(r.zoneName, siteName);
                    return (
                      <button
                        key={keyOf(r)}
                        type="button"
                        className={`vt__bar vt__bar--${r.severity} ${inside ? 'is-inside' : ''} ${open?.key === keyOf(r) ? 'is-open' : ''}`}
                        style={{ left: `${left}%`, width: `max(${width}%, 6px)` }}
                        data-label={place}
                        aria-haspopup="dialog"
                        aria-expanded={open?.key === keyOf(r)}
                        aria-label={`${p.personName}, visit ${n + 1} of ${p.visits.length}: ${zone} (${r.severity} security), ${timeText}, ${durText}. Show visit details.`}
                        title={`${zone} · ${timeText} · ${durText}`}
                        onClick={(e) => {
                          const bar = e.currentTarget;
                          setOpen((o) => (o?.key === keyOf(r) ? null : { key: keyOf(r), bar }));
                        }}
                      >
                        {place !== 'none' && (
                          <span className="vt__label" aria-hidden>
                            {short ? (
                              <em>{inside ? 'now' : formatDuration(r.dwellMinutes).replace(/ \d+s$/, '')}</em>
                            ) : (
                              <>
                                {timeText} <em>· {durText}</em>
                              </>
                            )}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {openVisit && open && box && (
        <VisitDetails
          key={open.key}
          record={openVisit}
          siteId={siteId}
          siteName={siteName}
          tz={tz}
          now={openEnd}
          anchor={open.bar}
          container={box}
          onClose={close}
          visitNumber={openPerson ? { n: openPerson.visits.indexOf(openVisit) + 1, of: openPerson.visits.length } : undefined}
        />
      )}

      <div className="vt__legend" aria-hidden>
        <span>One row per visitor, a bar per visit</span>
        <span><i className="level-dot level-dot--high" /> High security</span>
        <span><i className="level-dot level-dot--medium" /> Medium security</span>
        <span><i className="level-dot level-dot--low" /> Low security</span>
        <span><i className="vt__legend-inside" /> Still inside</span>
      </div>
    </div>
  );
}
