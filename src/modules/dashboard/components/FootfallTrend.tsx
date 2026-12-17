import * as d3 from 'd3';
import { useId, useState } from 'react';
import { dashboardApi } from '../services/dashboard-api';
import { formatNumber } from '@/shared/lib/format';
import { addDays, zonedMidnight, type DayWindow } from '@/shared/lib/time';
import { useAsync } from '@/shared/hooks/useAsync';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { useSeen } from '@/shared/charts/useSeen';
import { Skeleton, SkeletonShape, smoothPath } from '@/shared/ui/StateViews';
import { mouseOnly } from '@/shared/lib/pointer';
import { useCardExpanded } from '@/shared/ui/card-expanded';

/* ══ Footfall: the last 7 days ════════════════════════════════════
   One footfall call per day: past days are whole days, the selected day is
   the same window as the card's headline (so "today" means today so far).

   A smooth line through the week with a soft fill, a dashed line at the
   average of the earlier days, hollow points per day and a solid one for the
   selected day. Days with no visits at all are days without data (the feed
   wasn't running), not quiet days: they sit as grey points on the baseline,
   joined by a dashed line, and stay out of the average. Point at a day to
   read it in the footer, which otherwise shows the day's peak hour. */

const DAYS = 7;
const BASE_H = 96; // plot height, px (taller in the expanded view)
const PAD = { top: 12, right: 14, bottom: 4, left: 14 };
const dayShort = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const dayLong = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/* the placeholder: a week's line through hollow points, today solid, under a
   dashed average, laid out exactly like the chart */
const SKEL_WEEK = [0.5, 0.36, 0.44, 0.3, 0.4, 0.26, 0.34];
function drawWeekSkeleton(w: number, h: number) {
  const x = (i: number) => PAD.left + (i / (DAYS - 1)) * (w - PAD.left - PAD.right);
  const y = (f: number) => PAD.top + f * (h - PAD.top - PAD.bottom);
  const pts = SKEL_WEEK.map((f, i) => [x(i), y(f)] as [number, number]);
  const avg = y(0.38);
  return (
    `<line x1='${PAD.left - 8}' x2='${w - PAD.right + 8}' y1='${avg}' y2='${avg}' stroke='black' stroke-width='1.5' stroke-dasharray='4 4' opacity='0.6'/>` +
    `<path d='${smoothPath(pts)} V${h - 0.5} H${pts[0][0]} Z' opacity='0.3'/>` +
    `<path d='${smoothPath(pts)}' fill='none' stroke='black' stroke-width='2.5' stroke-linecap='round'/>` +
    pts.map(([px, py], i) => (i === DAYS - 1 ? `<circle cx='${px}' cy='${py}' r='5.5'/>` : `<circle cx='${px}' cy='${py}' r='4.5' fill='white' stroke='black' stroke-width='2'/>`)).join('')
  );
}

interface FootfallTrendProps {
  siteId: string;
  tz: string;
  date: string;
  isToday: boolean;
  current: DayWindow;
  /** Changing this re-fetches silently (live refresh). */
  refreshToken: unknown;
  /** The selected day's entries per hour, for the footer. */
  stats: { peakHour: string; peakCount: number; perHour: number } | null;
  /** Keep the skeleton while the card's headline is loading: a card fills in top-down. */
  hold?: boolean;
}

export function FootfallTrend({ siteId, tz, date, isToday, current, refreshToken, stats, hold = false }: FootfallTrendProps) {
  const H = useCardExpanded() ? 200 : BASE_H;
  const [hover, setHover] = useState<number | null>(null);
  const [plotRef, { width }] = useElementSize<HTMLDivElement>();
  const [seenRef, seen] = useSeen<SVGSVGElement>();
  const gradId = `ft-fill-${useId().replace(/:/g, '')}`;
  const dates = Array.from({ length: DAYS }, (_, i) => addDays(date, i - (DAYS - 1)));

  const week = useAsync(
    (signal) =>
      Promise.all(
        dates.map((d) =>
          d === date
            ? dashboardApi.footfall({ siteId, ...current }, signal)
            : dashboardApi.footfall({ siteId, fromUtc: zonedMidnight(d, tz), toUtc: zonedMidnight(addDays(d, 1), tz) }, signal),
        ),
      ),
    [siteId, tz, date],
    refreshToken,
    `dashboard.week|${siteId}|${date}`,
  );

  if (week.error) return <p className="mviz__note">Trend unavailable · {week.error}</p>;

  const values = (week.data ?? []).map((r) => r.footfall);
  const has = (i: number) => (values[i] ?? 0) > 0;
  const pastDays = values.slice(0, -1).filter((v) => v > 0);
  const avg = pastDays.length ? d3.mean(pastDays)! : null;

  /* ── geometry ── */
  const W = Math.max(0, width);
  const x = d3.scalePoint<number>().domain(d3.range(DAYS)).range([PAD.left, W - PAD.right]);
  const top = Math.max(1, d3.max(values) ?? 0, avg ?? 0) * 1.12;
  const y = d3.scaleLinear().domain([0, top]).range([H - PAD.bottom, PAD.top]);
  const base = y(0);
  const px = (i: number) => x(i) ?? 0;
  const py = (i: number) => (has(i) ? y(values[i]) : base);

  const last = DAYS - 1;
  // today is still filling up: the step into it is dashed (unfinished), so a
  // low "so far" number never reads as a day that crashed
  const partial = (i: number) => isToday && i === last;
  // the solid line and fill run through complete days with data (consecutive runs)
  const line = d3.line<number>().defined((i) => has(i) && !partial(i)).x(px).y(py).curve(d3.curveMonotoneX);
  const area = d3.area<number>().defined((i) => has(i) && !partial(i)).x(px).y0(base).y1(py).curve(d3.curveMonotoneX);
  const idx = d3.range(DAYS);
  // dashed links wherever a no-data day sits next to another day, and into today
  const gaps = idx.slice(1).filter((i) => !has(i) || !has(i - 1) || partial(i));

  const loading = hold || (week.loading && !week.data);
  const shown = hover;
  const label = (i: number) => (dates[i] === date && isToday ? 'Today' : dayShort(dates[i]));

  return (
    <div className="mviz ft">
      <div className="mviz__head">
        <span>Last 7 days</span>
        <span className="mviz__hint">{loading ? '' : avg != null ? `7d avg · ${formatNumber(avg)}` : 'no earlier days yet'}</span>
      </div>

      <div ref={plotRef} className="ft__plot" style={{ height: H }} onPointerLeave={mouseOnly(() => setHover(null))}>
        {loading ? (
          <SkeletonShape height={H} draw={drawWeekSkeleton} />
        ) : (
          W > 0 && (
            <svg
              ref={seenRef}
              width={W}
              height={H}
              className="ft__svg"
              data-seen={seen || undefined}
              role="img"
              aria-label={`Footfall for the last 7 days: ${dates.map((d, i) => `${dayLong(d)} ${has(i) ? formatNumber(values[i]) : 'no data'}`).join(', ')}${avg != null ? `. Average ${formatNumber(avg)} a day.` : ''}`}
            >
              <defs>
                <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" className="ft__grad-top" />
                  <stop offset="100%" className="ft__grad-bottom" />
                </linearGradient>
              </defs>
              <line className="ft__base" x1={PAD.left - 8} x2={W - PAD.right + 8} y1={base} y2={base} />
              {avg != null && (
                <g className="ft__avg">
                  <line x1={PAD.left - 8} x2={W - PAD.right + 8} y1={y(avg)} y2={y(avg)} />
                  <text x={PAD.left - 6} y={y(avg) - 5}>
                    avg
                  </text>
                </g>
              )}

              <g className="ft__draw">
                <path className="ft__area" d={area(idx) ?? ''} style={{ fill: `url(#${gradId})` }} />
                {gaps.map((i) => (
                  <line
                    key={i}
                    className={`ft__gap ${i === last ? 'is-today' : ''}`}
                    x1={px(i - 1)}
                    y1={py(i - 1)}
                    x2={px(i)}
                    y2={py(i)}
                  />
                ))}
                <path className="ft__line" d={line(idx) ?? ''} />
              </g>

              {idx.map((i) => {
                const sel = dates[i] === date;
                return (
                  <g key={i} className={`ft__pt ${has(i) ? '' : 'is-empty'} ${sel ? 'is-sel' : ''} ${hover === i ? 'is-hover' : ''}`}>
                    {sel && <circle className="ft__halo" cx={px(i)} cy={py(i)} r={10} />}
                    <circle className="ft__dot" cx={px(i)} cy={py(i)} r={sel || hover === i ? 5 : 4.5} />
                  </g>
                );
              })}

              {/* a hit column per day */}
              {idx.map((i) => (
                <rect
                  key={`hit-${i}`}
                  className="ft__hit"
                  x={px(i) - (W - PAD.left - PAD.right) / (DAYS - 1) / 2}
                  y={0}
                  width={(W - PAD.left - PAD.right) / (DAYS - 1)}
                  height={H}
                  onPointerEnter={() => setHover(i)}
                />
              ))}
            </svg>
          )
        )}
      </div>

      <div className="ft__axis" aria-hidden>
        {dates.map((d, i) => (
          <span key={d} className={d === date ? 'is-sel' : hover === i ? 'is-hover' : ''} style={{ left: W ? px(i) : `${(i / (DAYS - 1)) * 100}%` }}>
            {label(i)}
          </span>
        ))}
      </div>

      <div className="ft__foot">
        {loading ? (
          <Skeleton height={10} width="60%" />
        ) : shown != null ? (
          <span>
            {dayLong(dates[shown])} · <strong>{has(shown) ? formatNumber(values[shown]) : 'no data'}</strong>
            {has(shown) ? ` entries${dates[shown] === date && isToday ? ' so far' : ''}` : ''}
          </span>
        ) : stats ? (
          <>
            <span>
              Peak: <strong>{stats.peakHour}</strong> ({formatNumber(stats.peakCount)} entries)
            </span>
            <span className="ft__rate" title="Average entries per hour, over the hours with any entries">
              ~{formatNumber(stats.perHour)}/hr
            </span>
          </>
        ) : (
          <span>{isToday ? 'Today so far' : dayLong(date)} · {formatNumber(values.at(-1) ?? 0)} entries</span>
        )}
      </div>
    </div>
  );
}
