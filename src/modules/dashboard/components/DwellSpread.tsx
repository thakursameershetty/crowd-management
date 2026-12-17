import * as d3 from 'd3';
import { useId, useState, type PointerEvent } from 'react';
import { dashboardApi } from '../services/dashboard-api';
import { formatDuration, formatNumber } from '@/shared/lib/format';
import type { DayWindow } from '@/shared/lib/time';
import { useAsync } from '@/shared/hooks/useAsync';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { useSeen } from '@/shared/charts/useSeen';
import { Skeleton, SkeletonShape, smoothPath } from '@/shared/ui/StateViews';
import { mouseOnly } from '@/shared/lib/pointer';
import { useCardExpanded } from '@/shared/ui/card-expanded';

/* ══ How long visits last ═══════════════════════════════════════════
   The dwell endpoint gives only an average, which a few long stays can drag
   up; this shows the spread behind it, from one entry-exit page of SAMPLE
   finished visits, as a smooth curve (a kernel density estimate):
   - the middle half of visits (25th–75th percentile) is shaded,
   - a line marks the median, and a diamond the average the card headlines,
   - the axis stops near the 95th percentile, so a handful of very long stays
     don't squash the curve; anything longer is counted in the last tick ("1h+").
   Point anywhere to read what share of visits ended by then.

   The sample must be visits that have had time to END. The newest entries
   are mostly people still inside, and the few of them that have already
   left are by definition the short visits — sampling those skews the spread
   short. So on a day still in progress the sample is visits that entered at
   least SETTLED_MS ago; on a past day it is the whole day. */

/* the placeholder: the usual shape of visit lengths (a quick rise, a long
   tail), its middle half shaded and the median marked, like the chart */
const SKEL_X = [0, 0.06, 0.14, 0.22, 0.3, 0.4, 0.52, 0.66, 0.82, 1];
const SKEL_Y = [0.97, 0.78, 0.3, 0.1, 0.18, 0.42, 0.6, 0.74, 0.83, 0.88];
function drawSpreadSkeleton(w: number, h: number) {
  const pts = SKEL_X.map((f, i) => [2 + f * (w - 4), 4 + SKEL_Y[i] * (h - 6)] as [number, number]);
  const line = smoothPath(pts);
  const [m0, m1, med] = [0.16 * w, 0.4 * w, 0.25 * w];
  return (
    `<clipPath id='mid'><rect x='${m0}' y='0' width='${m1 - m0}' height='${h}'/></clipPath>` +
    `<path d='${line} V${h} H2 Z' opacity='0.22'/>` +
    `<path d='${line} V${h} H2 Z' opacity='0.35' clip-path='url(#mid)'/>` +
    `<line x1='${med}' x2='${med}' y1='${h}' y2='${4 + 0.16 * (h - 6)}' stroke='black' stroke-width='1.5' stroke-dasharray='3 3'/>` +
    `<path d='${line}' fill='none' stroke='black' stroke-width='2.5' stroke-linecap='round'/>` +
    `<line x1='0' x2='${w}' y1='${h - 0.5}' y2='${h - 0.5}' stroke='black' stroke-width='1' opacity='0.5'/>`
  );
}

const SAMPLE = 500;
const SETTLED_MS = 3 * 3_600_000;
const MIN_SETTLED = 20;
const BASE_H = 96; // plot height, px (taller in the expanded view)
const PAD = { left: 6, right: 6, top: 14 };
/* where the axis can end, in minutes: the first one past the 95th percentile */
const CAPS = [20, 30, 45, 60, 90, 120, 180, 240, 360];

/** "9m", "1h", "1h 30m" */
const fm = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r}m`;
  const h = Math.floor(r / 60);
  const mm = r % 60;
  return mm ? `${h}h ${mm}m` : `${h}h`;
};

interface DwellSpreadProps {
  siteId: string;
  current: DayWindow;
  /** The day is still in progress (today). */
  isLive: boolean;
  refreshToken: unknown;
  /** The card's headline average (from the dwell endpoint), marked on the curve. */
  avgMinutes: number | null;
  /** Keep the skeleton while the card's headline is loading: a card fills in top-down. */
  hold?: boolean;
}

export function DwellSpread({ siteId, current, isLive, refreshToken, avgMinutes, hold = false }: DwellSpreadProps) {
  const H = useCardExpanded() ? 200 : BASE_H;
  const [hover, setHover] = useState<number | null>(null); // minutes under the pointer
  const [plotRef, { width }] = useElementSize<HTMLDivElement>();
  const [seenRef, seen] = useSeen<SVGSVGElement>();
  const uid = useId().replace(/:/g, '');

  const sample = useAsync(
    async (signal) => {
      const settled = current.toUtc - SETTLED_MS;
      const page = (toUtc: number) => dashboardApi.entries({ siteId, fromUtc: current.fromUtc, toUtc, pageSize: SAMPLE, pageNumber: 1 }, signal);
      if (!isLive || settled <= current.fromUtc) return page(current.toUtc);
      const first = await page(settled);
      // too few settled visits (the day's data only started recently): use
      // every visit that has ended so far rather than show nothing
      const ended = first.records.filter((r) => r.dwellMinutes != null).length;
      return ended >= MIN_SETTLED ? first : page(current.toUtc);
    },
    [siteId, current.fromUtc, isLive],
    refreshToken,
    `dashboard.dwellSample|${siteId}|${current.fromUtc}|${isLive}`,
  );

  if (sample.error) return <p className="mviz__note">Visit lengths unavailable · {sample.error}</p>;

  const minutes = (sample.data?.records ?? [])
    .map((r) => r.dwellMinutes)
    .filter((m): m is number => m != null)
    .sort((a, b) => a - b);
  const total = minutes.length;
  const loading = hold || (sample.loading && !sample.data);
  if (!loading && sample.data && !total) return <p className="mviz__note">No completed visits yet.</p>;

  /* ── the numbers ── */
  const q = (p: number) => (total ? d3.quantileSorted(minutes, p)! : 0);
  const median = q(0.5);
  const p25 = q(0.25);
  const p75 = q(0.75);
  const cap = CAPS.find((c) => c >= q(0.95)) ?? CAPS.at(-1)!;
  const beyond = minutes.filter((m) => m > cap).length;

  /* ── the curve: a Gaussian kernel density, Silverman's bandwidth ── */
  const sd = d3.deviation(minutes) ?? 1;
  const bw = Math.max(cap / 60, 1.06 * sd * Math.pow(Math.max(total, 1), -0.2));
  const STEPS = 90;
  const grid = d3.range(STEPS + 1).map((i) => (i / STEPS) * cap);
  const density = grid.map((x) => {
    let s = 0;
    for (const m of minutes) {
      const u = (x - m) / bw;
      s += Math.exp(-0.5 * u * u);
    }
    return s;
  });
  const top = d3.max(density) || 1;

  /* ── geometry ── */
  const W = Math.max(0, width);
  const xs = d3.scaleLinear().domain([0, cap]).range([PAD.left, W - PAD.right]);
  const ys = d3.scaleLinear().domain([0, top * 1.08]).range([H, PAD.top]);
  const pts = grid.map((x, i) => [xs(x), ys(density[i])] as [number, number]);
  const area = d3.area<[number, number]>().x((p) => p[0]).y0(H).y1((p) => p[1]).curve(d3.curveBasis)(pts) ?? '';
  const line = d3.line<[number, number]>().x((p) => p[0]).y((p) => p[1]).curve(d3.curveBasis)(pts) ?? '';
  const yAt = (m: number) => {
    const i = Math.max(0, Math.min(STEPS, Math.round((m / cap) * STEPS)));
    return ys(density[i]);
  };
  // round steps (0 · 15m · 30m · 45m, or 0 · 30m · 1h · 1h 30m), ending on the cap
  const step = cap <= 30 ? 10 : cap <= 60 ? 15 : cap <= 120 ? 30 : 60;
  const ticks = d3.range(0, cap + 0.001, step);
  const under = (m: number) => (total ? Math.round((d3.bisectRight(minutes, m) / total) * 100) : 0);

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const [mx] = d3.pointer(e);
    setHover(Math.max(0, Math.min(cap, xs.invert(mx))));
  };

  return (
    <div className="mviz dw">
      <div className="mviz__head">
        <span>Visit length</span>
        <span className="mviz__hint">{total ? `median ${formatDuration(median)}` : ''}</span>
      </div>

      <div ref={plotRef} className="dw__plot" style={{ height: H }}>
        {loading ? (
          <SkeletonShape height={H} draw={drawSpreadSkeleton} />
        ) : (
          W > 0 && (
            <svg
              ref={seenRef}
              width={W}
              height={H}
              className="dw__svg"
              data-seen={seen || undefined}
              role="img"
              aria-label={`How long visits last, from ${formatNumber(total)} finished visits: median ${fm(median)}, half of visits between ${fm(p25)} and ${fm(p75)}${avgMinutes != null ? `, average ${fm(avgMinutes)}` : ''}.`}
              onPointerLeave={mouseOnly(() => setHover(null))}
            >
              <defs>
                <linearGradient id={`dw-fill-${uid}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" className="dw__grad-top" />
                  <stop offset="100%" className="dw__grad-bottom" />
                </linearGradient>
                {/* the middle half of visits, cut out of the curve's fill */}
                <clipPath id={`dw-mid-${uid}`}>
                  <rect x={xs(p25)} y={0} width={Math.max(0, xs(p75) - xs(p25))} height={H} />
                </clipPath>
              </defs>
              <line className="dw__base" x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} />
              <g className="dw__draw">
                <path className="dw__area" d={area} style={{ fill: `url(#dw-fill-${uid})` }} />
                <path className="dw__mid" d={area} clipPath={`url(#dw-mid-${uid})`} />
                <path className="dw__line" d={line} />
              </g>

              {/* median: a line up to the curve, labelled */}
              <line className="dw__median" x1={xs(median)} x2={xs(median)} y1={H} y2={yAt(median)} />
              <text className="dw__median-label" x={xs(median)} y={Math.max(10, yAt(median) - 6)} textAnchor="middle">
                median
              </text>
              {/* average (the card's headline number): a diamond on the baseline */}
              {avgMinutes != null && avgMinutes <= cap && (
                <g className="dw__avg" transform={`translate(${xs(avgMinutes)}, ${H})`}>
                  <rect x={-4} y={-4} width={8} height={8} transform="rotate(45)" />
                  <text x={xs(avgMinutes) > W - 40 ? -9 : 9} y={-4} textAnchor={xs(avgMinutes) > W - 40 ? 'end' : 'start'}>
                    avg
                  </text>
                </g>
              )}

              {/* the pointer: a guide and the share of visits that ended by then */}
              {hover != null && (
                <g className="dw__hover">
                  <line x1={xs(hover)} x2={xs(hover)} y1={PAD.top - 4} y2={H} />
                  <circle cx={xs(hover)} cy={yAt(hover)} r={4} />
                </g>
              )}
              <rect className="dw__hit" x={0} y={0} width={W} height={H} onPointerMove={onMove} onPointerDown={onMove} />
            </svg>
          )
        )}
      </div>

      <div className="dw__axis" aria-hidden>
        {ticks.map((t, i) => (
          <span key={t} style={{ left: W ? xs(t) : `${(t / cap) * 100}%` }} data-edge={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : undefined}>
            {i === ticks.length - 1 && beyond ? `${fm(t)}+` : fm(t)}
          </span>
        ))}
      </div>

      <div className="ft__foot">
        {loading ? (
          <Skeleton height={10} width="60%" />
        ) : hover != null ? (
          <span>
            <strong>{under(hover)}%</strong> of visits are under {fm(hover)}
          </span>
        ) : (
          <span>
            Half of visits last <strong>{fm(p25)}–{fm(p75)}</strong>
            <span className="dw__shaded"> (shaded)</span>
          </span>
        )}
      </div>
    </div>
  );
}
