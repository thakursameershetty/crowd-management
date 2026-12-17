import * as d3 from 'd3';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { dashboardApi } from '../services/dashboard-api';
import type { OccupancyBucket, Site } from '@/contracts';
import { bucketHour, formatNumber } from '@/shared/lib/format';
import { addDays, zonedMidnight } from '@/shared/lib/time';
import { useAsync } from '@/shared/hooks/useAsync';
import { Skeleton, SkeletonShape } from '@/shared/ui/StateViews';
import { Card, CardState } from '@/shared/ui/Card';
import { GaugeIcon } from '@/shared/icons/animated';
import { RollingNumber } from '@/shared/ui/RollingNumber';
import { Select } from '@/shared/ui/Select';
import { drawClockSkeleton, PopularClock } from './PopularClock';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import { hapticTick } from '@/shared/lib/pointer';

/* ══ Popular times ═════════════════════════════════════════
   How busy each hour is, against what is USUAL for that weekday.

   One headline (how many now, or the day's peak), one verdict against the
   usual, one quiet line of context, then the hours. Details live in a
   tooltip over the bar you point at, not in more text.

   "Usual" is the hourly occupancy averaged over the previous four of the
   same weekday: four calls to the occupancy endpoint, nothing invented.
   On today the current hour is the live count over a grey "usual" ghost,
   and hours still to come show the usual profile as a forecast. The day
   picker shows any weekday's usual pattern. */

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const USUAL_WEEKS = 4;
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);

/* The API's hourly buckets are whole UTC hours. In a venue whose offset isn't a
   whole number of hours (India is UTC+5:30) they run 13:30–14:30 and so on, and
   the first one of a day starts at 23:30 the evening before. So each bucket is
   filed under the local hour it starts in, and only if it starts on that day. */
const hourKey = (local: string) => `${bucketHour(local).slice(0, 2)}:00`;
/** "15/12/2026 23:30:00" belongs to 2026-12-15. */
const onDate = (local: string, date: string) => {
  const [y, m, d] = date.split('-');
  return local.startsWith(`${d}/${m}/${y}`);
};

/** Monday = 0 … Sunday = 6 for a YYYY-MM-DD date. */
const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;

/** The `USUAL_WEEKS` most recent dates on weekday `w`, strictly before `date`. */
function usualDates(date: string, w: number) {
  let d = addDays(date, -1);
  while (weekdayOf(d) !== w) d = addDays(d, -1);
  return Array.from({ length: USUAL_WEEKS }, (_, i) => addDays(d, -7 * i));
}

type Kind = 'actual' | 'live' | 'forecast' | 'usual';
interface Bar {
  hour: string;
  kind: Kind;
  value: number; // what the bar shows
  usual: number; // that hour's usual, for the ghost and the tooltip
}
type Tone = 'busy' | 'quiet' | 'even' | 'muted';
type View = 'clock' | 'bars';
const VIEW_KEY = 'pt-view';

interface PopularTimesCardProps {
  site: Site;
  date: string;
  isToday: boolean;
  /** The selected day's hourly occupancy (already loaded by the dashboard). */
  buckets: OccupancyBucket[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** People inside right now (today only). */
  live: number | null;
}

const shortDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function PopularTimesCard({ site, date, isToday, buckets, loading, error, onRetry, live }: PopularTimesCardProps) {
  const dayWeekday = weekdayOf(date);
  const [tab, setTab] = useState(dayWeekday);
  const [hover, setHover] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  // callback ref: the bars only mount once loading finishes, so a mount-time ref would miss them
  const [barsEl, setBarsEl] = useState<HTMLDivElement | null>(null);
  /* Bars scrub like the clock: press and drag sideways and the hour follows
     the pointer by its position; a mouse simply points. Vertical swipes still
     scroll the page (touch-action: pan-y). */
  const barScrub = useRef<{ id: number; touch: boolean } | null>(null);
  const lastBar = useRef<number | null>(null);
  // Clock or Bars, remembered in this browser
  const [view, setViewState] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === 'bars' ? 'bars' : 'clock'));
  const setView = (v: View) => {
    setViewState(v);
    setHover(null);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  };
  // where the clock's hand points: the venue's current minute (refreshed each minute)
  const now = useNow(60_000);

  /* ── usual: the previous four of the picked weekday, averaged by hour ── */
  const dates = useMemo(() => usualDates(date, tab), [date, tab]);
  const usual = useAsync(
    (signal) =>
      Promise.all(
        dates.map((d) =>
          dashboardApi.occupancy({ siteId: site.siteId, fromUtc: zonedMidnight(d, site.timezone), toUtc: zonedMidnight(addDays(d, 1), site.timezone) }, signal),
        ),
      ),
    [site.siteId, site.timezone, dates.join()],
    undefined,
    `dashboard.usual|${site.siteId}|${dates.join()}`,
  );
  const usualByHour = useMemo(() => {
    const sums = new Map<string, number[]>();
    for (const [k, day] of (usual.data ?? []).entries()) {
      for (const b of day.buckets) {
        if (!onDate(b.local, dates[k])) continue;
        const h = hourKey(b.local);
        if (!sums.has(h)) sums.set(h, []);
        sums.get(h)!.push(b.avg);
      }
    }
    return new Map(HOURS.map((h) => [h, d3.mean(sums.get(h) ?? []) ?? 0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usual.data]);

  // no past weeks recorded (e.g. the feed only started today): nothing is "usual" yet
  const hasHistory = [...usualByHour.values()].some((v) => v > 0);

  /* ── the 24 hours ── */
  const isSameDay = tab === dayWeekday;
  const dayBuckets = buckets.filter((b) => onDate(b.local, date));
  const actualByHour = new Map(dayBuckets.map((b) => [hourKey(b.local), b.avg]));
  // the current hour comes from the venue's clock, not the newest bucket: in a
  // half-hour zone the newest bucket (12:30–13:30) still belongs to 12 at 13:38
  const [hh, mm] = formatClockIn(now, site.timezone).split(':').map(Number);
  const currentIndex = isToday ? hh : -1;
  const bars: Bar[] = HOURS.map((hour, i) => {
    const u = usualByHour.get(hour) ?? 0;
    if (!isSameDay) return { hour, kind: 'usual', value: u, usual: u };
    if (isToday && i === currentIndex)
      // live count; until the feed reports, this hour's bucket or else the last one
      return { hour, kind: 'live', value: live ?? actualByHour.get(hour) ?? actualByHour.get(HOURS[i - 1]) ?? 0, usual: u };
    if (actualByHour.has(hour) && (!isToday || i < currentIndex)) return { hour, kind: 'actual', value: actualByHour.get(hour)!, usual: u };
    return { hour, kind: 'forecast', value: u, usual: u };
  });

  /* ── always the whole day: empty hours keep a dot on the baseline ── */
  const from = 0;
  const to = 23;
  const shownBars = bars.slice(from, to + 1);
  const max = d3.max(shownBars, (b) => Math.max(b.value, b.usual)) || 1;
  const pct = (v: number) => `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%`;

  /* grow in once, the first time the bars are on screen */
  useEffect(() => {
    if (!barsEl || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.3 });
    io.observe(barsEl);
    return () => io.disconnect();
  }, [barsEl, seen]);

  /* ── the headline: one number, one verdict, one line ── */
  const liveBar = bars.find((b) => b.kind === 'live');
  const usualPeak = d3.greatest(bars, (b) => b.usual);
  const dayPeak = d3.greatest(
    bars.filter((b) => b.kind === 'actual' || b.kind === 'live'),
    (b) => b.value,
  );
  const verdict = (now: number, usualNow: number): { text: string; tone: Tone } => {
    if (!hasHistory || !usualNow) return { text: 'Building history', tone: 'muted' };
    const r = now / usualNow;
    return r > 1.15 ? { text: 'Busier than usual', tone: 'busy' } : r < 0.85 ? { text: 'Quieter than usual', tone: 'quiet' } : { text: 'As busy as usual', tone: 'even' };
  };
  let head: { value: number | null; unit: string; badge?: { text: string; tone: Tone }; note: string };
  if (isSameDay && liveBar) {
    // today: the live count, or this hour's average until the feed reports
    head = {
      value: liveBar.value,
      unit: live != null ? 'inside now' : 'inside this hour',
      badge: verdict(liveBar.value, liveBar.usual),
      note: hasHistory
        ? `Usually ${formatNumber(liveBar.usual)} at this hour · peaks around ${usualPeak?.hour}`
        : `A usual ${WEEKDAY_NAMES[tab]} shows here after a few weeks of data`,
    };
  } else if (isSameDay) {
    head = dayPeak
      ? {
          value: dayPeak.value,
          unit: `at the ${dayPeak.hour} peak`,
          badge: hasHistory ? verdict(dayPeak.value, dayPeak.usual) : undefined,
          note: hasHistory ? `A usual ${WEEKDAY_NAMES[tab]} peaks around ${usualPeak?.hour}` : `No earlier ${WEEKDAY_NAMES[tab]}s to compare with`,
        }
      : { value: null, unit: '', note: 'No visits recorded that day' };
  } else {
    head = hasHistory
      ? {
          value: usualPeak?.usual ?? 0,
          unit: `usual peak · ${usualPeak?.hour}`,
          note: `Average of ${shortDate(dates[dates.length - 1])} – ${shortDate(dates[0])}`,
        }
      : { value: null, unit: '', note: `No past ${WEEKDAY_NAMES[tab]}s recorded yet` };
  }

  /* ── the tooltip for the hour being pointed at ── */
  const tip = hover != null ? bars[hover] : null;
  const tipText = tip
    ? tip.kind === 'actual' || tip.kind === 'live'
      ? `${formatNumber(tip.value)} inside${hasHistory ? ` · usual ${formatNumber(tip.usual)}` : ''}`
      : hasHistory
        ? `usually ${formatNumber(tip.usual)} inside`
        : 'no data yet'
    : '';
  const onBarsKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    setHover((h) => Math.min(to, Math.max(from, (h ?? (liveBar ? currentIndex : from)) + d)));
  };

  /* ── the clock's hub and hand ── */
  const nowAt = isToday && isSameDay && liveBar ? currentIndex + mm / 60 : null;
  const peakIndex = !isSameDay ? (usualPeak ? bars.indexOf(usualPeak) : null) : !isToday && dayPeak ? bars.indexOf(dayPeak) : null;
  const hub = {
    value: head.value != null ? <RollingNumber value={Math.round(head.value)} /> : '—',
    label: head.value != null ? head.unit : 'No data',
  };
  const hoverHub = (i: number) => {
    const b = bars[i];
    const measured = b.kind === 'actual' || b.kind === 'live';
    if (measured) return { value: formatNumber(Math.round(b.value)), label: `${b.hour}${hasHistory ? ` · usual ${formatNumber(Math.round(b.usual))}` : ''}` };
    return hasHistory ? { value: formatNumber(Math.round(b.usual)), label: `${b.hour} · usually` } : { value: '—', label: `${b.hour} · no data` };
  };

  /* ── the clock's legend: only what is actually drawn ── */
  type Key = 'past' | 'hours' | 'now' | 'ahead' | 'usual' | 'peak' | 'outline';
  const legend: { key: Key; label: string }[] = isSameDay
    ? isToday && liveBar
      ? [
          { key: 'past', label: 'Earlier today' },
          { key: 'now', label: 'Now' },
          ...(hasHistory ? ([{ key: 'ahead', label: 'Usual ahead' }, { key: 'outline', label: 'Usual day' }] as const) : []),
        ]
      : [{ key: 'hours', label: 'Hours' }, { key: 'peak', label: 'Peak' }, ...(hasHistory ? ([{ key: 'outline', label: 'Usual day' }] as const) : [])]
    : hasHistory
      ? [
          { key: 'usual', label: 'Usual' },
          { key: 'peak', label: 'Usual peak' },
        ]
      : [];

  /* ── the day picker: the selected day, or any weekday's usual pattern ── */
  // full names in the menu, short ones on the trigger; the selected date's
  // weekday is tagged (its real hours), the rest show their usual pattern
  const dayOptions = WEEKDAY_NAMES.map((name, i) => {
    const own = i === dayWeekday;
    return {
      value: i,
      label: name,
      short: own ? (isToday ? 'Today' : shortDate(date)) : name.slice(0, 3),
      tag: own ? { text: isToday ? 'Today' : shortDate(date), tone: 'accent' as const } : { text: 'Usual', tone: 'muted' as const },
    };
  });

  const barAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const k = Math.floor(((e.clientX - box.left) / box.width) * shownBars.length);
    return from + Math.min(shownBars.length - 1, Math.max(0, k));
  };
  const pickBar = (i: number) => {
    if (i === lastBar.current) return;
    lastBar.current = i;
    setHover(i);
    if (barScrub.current?.touch) hapticTick();
  };
  const onBarsDown = (e: PointerEvent<HTMLDivElement>) => {
    barScrub.current = { id: e.pointerId, touch: e.pointerType !== 'mouse' };
    e.currentTarget.setPointerCapture(e.pointerId);
    lastBar.current = null;
    pickBar(barAt(e));
  };
  const onBarsMove = (e: PointerEvent<HTMLDivElement>) => {
    if (barScrub.current?.id === e.pointerId || e.pointerType === 'mouse') pickBar(barAt(e));
  };
  const onBarsUp = (e: PointerEvent<HTMLDivElement>) => {
    if (barScrub.current?.id !== e.pointerId) return;
    barScrub.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  return (
    <Card
      expandable
      title="Popular times"
      info={{
        label: 'What does Popular times show?',
        content: (
          <>
            <strong>How busy the venue is through the day</strong>: each hour is the average number of people inside, drawn as a
            24-hour clock (midnight at the top) or as bars, switched with the buttons. Today is compared with a usual day for this
            weekday. <strong>Usual</strong> is each hour's average number of people inside on the <strong>previous 4 of the same weekday</strong>{' '}
            (e.g. the last four Mondays). <strong>Solid blue</strong> is right now (on the clock, the pulsing dot marks the minute),{' '}
            <strong>lighter blue</strong> is the hours that already happened today, and <strong>striped blue</strong> is the usual for hours
            still to come; on the clock, the <strong>grey outline</strong> traces a usual day, and the <strong>busiest hour</strong> is marked.
            Pick another weekday to see its usual pattern.
          </>
        ),
      }}
      subtitle="Busyness by hour"
      icon={GaugeIcon}
      actions={
        <div className="pt__actions">
          <Select label="Day" size="sm" align="end" className="pt__day" value={tab} options={dayOptions} onChange={setTab} />
          <div className="pt__views" role="radiogroup" aria-label="Chart style">
            <button type="button" role="radio" aria-checked={view === 'clock'} aria-label="24-hour clock" title="24-hour clock" onClick={() => setView('clock')}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </button>
            <button type="button" role="radio" aria-checked={view === 'bars'} aria-label="Bars" title="Bars" onClick={() => setView('bars')}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M5 20v-6M10 20V8M15 20v-9M20 20V4" />
              </svg>
            </button>
          </div>
        </div>
      }
      onRefresh={() => {
        onRetry();
        usual.reload();
      }}
      refreshing={loading || usual.loading}
      className="pt"
    >
      <CardState loading={loading || usual.loading} error={error ?? usual.error} onRetry={onRetry} minHeight={220} skeleton={<PopularTimesSkeleton view={view} />}>
        {view === 'clock' ? (
          // dial and details: side by side when the card is wide, stacked when not
          <div className="pt__clockview">
            <PopularClock
              hours={bars}
              showUsual={hasHistory && isSameDay}
              nowAt={nowAt}
              peakIndex={peakIndex}
              hover={hover}
              onHover={setHover}
              hub={hub}
              hoverHub={hoverHub}
              ariaLabel={`${head.value != null ? `${formatNumber(Math.round(head.value))} ${head.unit}. ` : ''}${head.note}. A 24-hour clock of average people inside per hour. Use the arrow keys to read each hour.`}
            />
            {legend.length > 0 && (
              <ul className="ptc__legend" aria-label="Legend">
                {legend.map((l) => (
                  <li key={l.key}>
                    <i className={`ptc__key ptc__key--${l.key}`} aria-hidden />
                    {l.label}
                  </li>
                ))}
              </ul>
            )}
            <div className="pt__summary" aria-live="polite">
              {head.badge && <span className={`pt__badge pt__badge--${head.badge.tone}`}>{head.badge.text}</span>}
              <p className="pt__note">{head.note}</p>
            </div>
          </div>
        ) : (
        <>
        <div className="pt__head" aria-live="polite">
          <p className="pt__big">
            {head.value != null ? (
              <>
                <strong>
                  <RollingNumber value={Math.round(head.value)} />
                </strong>
                <span>{head.unit}</span>
              </>
            ) : (
              <span className="pt__none">No data</span>
            )}
          </p>
          {head.badge && <span className={`pt__badge pt__badge--${head.badge.tone}`}>{head.badge.text}</span>}
        </div>
        <p className="pt__note">{head.note}</p>

        <div className="pt__chart">
          <div
            ref={setBarsEl}
            className="pt__bars"
            style={{ gridTemplateColumns: `repeat(${shownBars.length}, 1fr)` }}
            data-seen={seen || undefined}
            data-live={liveBar ? true : undefined}
            role="img"
            tabIndex={0}
            aria-label={`${head.value != null ? `${formatNumber(Math.round(head.value))} ${head.unit}. ` : ''}${head.note}. Average people inside per hour, ${bars[from].hour} to ${bars[to].hour}. Use the arrow keys to read each hour.`}
            onKeyDown={onBarsKey}
            onBlur={() => setHover(null)}
            onPointerDown={onBarsDown}
            onPointerMove={onBarsMove}
            onPointerUp={onBarsUp}
            onPointerCancel={onBarsUp}
            onPointerLeave={(e) => {
              // a finger "leaves" as it lifts: only a mouse clears the selection
              if (e.pointerType !== 'mouse') return;
              lastBar.current = null;
              setHover(null);
            }}
          >
            {shownBars.map((b, k) => {
              const i = from + k;
              return (
                <span
                  key={b.hour}
                  className={`pt__bar pt__bar--${b.kind} ${hover === i ? 'is-hover' : ''} ${b.value <= 0 && !(b.kind === 'live' && b.usual > 0) ? 'is-empty' : ''}`} style={{ ['--i' as string]: k }}>
                  {b.kind === 'live' && <i className="pt__ghost" style={{ height: seen ? pct(b.usual) : 0 }} />}
                  <i className="pt__fill" style={{ height: seen ? pct(b.value) : 0 }} />
                </span>
              );
            })}
            {tip && (
              <span
                className="pt__tip"
                // near either end the tooltip hangs inward, so it never leaves the card
                data-edge={hover! - from <= 1 ? 'start' : to - hover! <= 1 ? 'end' : undefined}
                style={{ left: `${((hover! - from + 0.5) / shownBars.length) * 100}%` }}
                aria-hidden
              >
                <b>{tip.hour}</b> {tipText}
              </span>
            )}
          </div>
          <div className="pt__axis" style={{ gridTemplateColumns: `repeat(${shownBars.length}, 1fr)` }} aria-hidden>
            {shownBars.map((b, k) => (
              <span key={b.hour}>{(from + k) % 3 === 0 ? b.hour.slice(0, 2) : ''}</span>
            ))}
          </div>
        </div>
        </>
        )}
      </CardState>
    </Card>
  );
}

/* a typical day's shape, hour by hour, so the placeholder already reads as
   "busyness by hour" */
const SKELETON_DAY = [0.16, 0.1, 0.07, 0.05, 0.05, 0.09, 0.18, 0.34, 0.5, 0.6, 0.68, 0.76, 0.84, 0.78, 0.7, 0.68, 0.74, 0.86, 0.95, 0.88, 0.72, 0.54, 0.38, 0.24];

/** The placeholder takes the shape of the view that is picked: the dial with
    its legend and summary beside it, or the hour bars under the big number. */
function PopularTimesSkeleton({ view }: { view: 'clock' | 'bars' }) {
  if (view === 'clock') {
    return (
      <div className="pt__clockview">
        <div className="ptc">
          <div className="ptc__skel">
            <SkeletonShape height="100%" draw={(w) => drawClockSkeleton(w)} />
          </div>
        </div>
        <div className="ptc__legend">
          {[64, 36].map((w, i) => (
            <div key={i} className="skel-row">
              <Skeleton height={12} width={12} radius={3} />
              <Skeleton height={10} width={w} />
            </div>
          ))}
        </div>
        <div className="pt__summary">
          <Skeleton height={24} width={120} radius={99} />
          <Skeleton height={10} width="90%" />
          <Skeleton height={10} width="60%" />
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="skel-row">
        <Skeleton height={34} width={72} />
        <Skeleton height={12} width={80} />
        <span style={{ flex: 1 }} />
        <Skeleton height={24} width={118} radius={99} />
      </div>
      <Skeleton height={10} width="62%" />
      <div className="pt__chart">
        <div className="pt__bars" style={{ gridTemplateColumns: `repeat(${SKELETON_DAY.length}, 1fr)` }}>
          {SKELETON_DAY.map((h, i) => (
            <span key={i} className="pt__bar" style={{ justifyContent: 'center' }}>
              <Skeleton height={`${Math.round(h * 100)}%`} width="min(100%, 11px)" radius="99px 99px 3px 3px" />
            </span>
          ))}
        </div>
        <div className="pt__axis" style={{ gridTemplateColumns: `repeat(${SKELETON_DAY.length}, 1fr)` }}>
          {SKELETON_DAY.map((_, i) => (
            <span key={i}>{i % 3 === 0 && <Skeleton height={8} width={14} />}</span>
          ))}
        </div>
      </div>
    </>
  );
}
