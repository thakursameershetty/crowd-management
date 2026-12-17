import * as d3 from 'd3';
import { animate, motion, useMotionValue } from 'framer-motion';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { DemographicsBucket } from '@/contracts';
import { bucketHour, formatNumber } from '@/shared/lib/format';
import { SkeletonChart } from '@/shared/ui/StateViews';
import { Card, CardState } from '@/shared/ui/Card';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { UsersIcon } from '@/shared/icons/animated';
import { stillness } from '@/shared/ui/RollingCounter';
import { shouldAnimate } from '@/shared/lib/visibility';

/* ══ Gender mix ════════════════════════════════════════════
   The old "Gender over time" chart and "Gender split" donut, merged into
   one card. Built on Bencho's Stacked bars (components/ui/StackedBars) —
   its scrub, its stepped-back colours and its spring tooltip — but drawn
   as a curved stacked area, because the data is a continuous day rather
   than separate days.

   Male is the lower band and female sits on it, so the top edge is
   everyone inside. The API's demographics buckets are the *average number
   of people inside* per hour, which is why the headline averages them
   rather than adding them up.

   ── RUN ALONG IT ────────────────────────────────────────
   The hour under the pointer (or the arrow keys) gets a ring round its
   column, the rest of the area steps back — its colour mixed toward the
   card, never faded — and one tooltip glides beside it on a spring.

   ── THE SPLIT ───────────────────────────────────────────
   The day's split is the headline percentages; each hour's split is in the
   tooltip. When the data changes every point eases to its new place, and
   the same tween grows the area up out of the baseline the first time the
   card is seen. */

export const GENDER_COLORS = { male: '#4a63f0', female: '#f0709c' } as const;

type Point = { m: number; f: number };

/* the plot fills whatever height its card gives it, never less than this */
const MIN_H = 220;
const M = { top: 14, right: 10, bottom: 26, left: 40 };
const TIP_W = 172;
/** Room (px) the latest-value tags need to the left of their point. */
const END_TAG_ROOM = 160;
/* StackedBars' spring: quick to arrive, no visible ring-on */
const SPRING = { type: 'spring' as const, stiffness: 380, damping: 34 };
const TWEEN = { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const };

interface GenderMixCardProps {
  buckets: DemographicsBucket[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function GenderMixCard({ buckets, loading, error, onRetry }: GenderMixCardProps) {
  const [at, setAt] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const [plotRef, plotSize] = useElementSize<HTMLDivElement>();
  const width = plotSize.width;
  const H = Math.max(MIN_H, plotSize.height);
  // callback ref: the body only mounts once loading finishes
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const clipId = useId().replace(/:/g, '');

  const rows = useMemo(
    () => buckets.map((b) => ({ label: bucketHour(b.local), m: b.male, f: b.female })),
    [buckets],
  );
  const n = rows.length;

  /* ── headline: the day's split, averaged over the hours anyone was in ── */
  const open = rows.filter((r) => r.m + r.f > 0);
  const avgM = d3.mean(open, (r) => r.m) ?? 0;
  const avgF = d3.mean(open, (r) => r.f) ?? 0;
  const avgAll = avgM + avgF;
  const malePct = avgAll ? Math.round((avgM / avgAll) * 100) : 0;
  const femalePct = avgAll ? 100 - malePct : 0;

  /* ── the points: people inside, male and female ── */
  const target = useMemo<Point[]>(() => rows.map((r) => ({ m: r.m, f: r.f })), [rows]);

  /* The axis top, rounded the way the axis shows it. */
  const yTop = useMemo(() => {
    const top = d3.max(target, (p) => p.m + p.f) || 1;
    return d3.scaleLinear().domain([0, top]).nice(4).domain()[1];
  }, [target]);
  /* Points as a fraction of the plot height. The tween runs on these, so a
     refresh that changes the axis morphs on screen instead of easing old
     units against the new axis (which threw the shape out of the card). */
  const targetFrac = useMemo<Point[]>(
    () => target.map((p) => ({ m: p.m / yTop, f: p.f / yTop })),
    [target, yTop],
  );

  /* grow in once, the first time the card is on screen (StackedBars' rule) */
  useEffect(() => {
    const el = rootEl;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen, rootEl]);

  /* ── the tween: every point eases from where it is drawn to its target ── */
  const [drawn, setDrawn] = useState<Point[]>([]);
  const drawnRef = useRef<Point[]>([]);
  useEffect(() => {
    if (!seen) return;
    // reduced motion: nothing to tween — the render draws the target directly
    if (stillness()) return;
    // hidden or just back in view: jump to the new shape rather than tween from a stale one
    if (!shouldAnimate()) {
      drawnRef.current = targetFrac;
      setDrawn(targetFrac);
      return;
    }
    const from = drawnRef.current;
    const to = targetFrac;
    const ctl = animate(0, 1, {
      ...TWEEN,
      onUpdate: (t) => {
        const next = to.map((p, i) => {
          const a = from[i] ?? { m: 0, f: 0 };
          return { m: a.m + (p.m - a.m) * t, f: a.f + (p.f - a.f) * t };
        });
        drawnRef.current = next;
        setDrawn(next);
      },
    });
    return () => ctl.stop();
  }, [targetFrac, seen]);

  /* ── geometry ── */
  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = H - M.top - M.bottom;
  const { x, y, yTicks, xTicks, step } = useMemo(() => {
    const x = d3.scaleLinear().domain([0, Math.max(1, n - 1)]).range([0, innerW]);
    // the axis follows the *target*, so it does not wobble while points ease
    const y = d3.scaleLinear().domain([0, yTop]).range([innerH, 0]);
    const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(innerW / 56))));
    return {
      x,
      y,
      yTicks: y.ticks(4),
      xTicks: rows.map((r, i) => ({ i, label: r.label })).filter(({ i }) => i % every === 0),
      step: n > 1 ? innerW / (n - 1) : innerW,
    };
  }, [n, innerW, innerH, yTop, rows]);

  const paths = useMemo(() => {
    // back to the current axis' units, so everything below reads data values
    const pts: Point[] = stillness()
      ? target
      : drawn.length === n
        ? drawn.map((p) => ({ m: p.m * yTop, f: p.f * yTop }))
        : target.map(() => ({ m: 0, f: 0 }));
    const area = d3.area<Point>().curve(d3.curveMonotoneX).x((_, i) => x(i));
    const line = d3.line<Point>().curve(d3.curveMonotoneX).x((_, i) => x(i));
    return {
      male: area.y0(innerH).y1((p) => y(p.m))(pts) ?? '',
      female: area.y0((p) => y(p.m)).y1((p) => y(p.m + p.f))(pts) ?? '',
      maleEdge: line.y((p) => y(p.m))(pts) ?? '',
      topEdge: line.y((p) => y(p.m + p.f))(pts) ?? '',
      pts,
    };
  }, [drawn, target, n, x, y, innerH, yTop]);

  /* ── scrub: ring, highlight band and tooltip — placed at once, glide after ── */
  const bandX = useMotionValue(0);
  const bandW = useMotionValue(0);
  const ringY = useMotionValue(0);
  const tipX = useMotionValue(0);
  const ringH = useMotionValueHeight(ringY, innerH);
  const was = useRef<number | null>(null);
  useEffect(() => {
    if (at === null || at >= n) {
      was.current = null;
      return;
    }
    const cx = x(at);
    const left = Math.max(0, cx - step / 2);
    const right = Math.min(innerW, cx + step / 2);
    const p = paths.pts[at] ?? { m: 0, f: 0 };
    const top = y(p.m + p.f);
    /* beside the column: right while it fits there, else left */
    const tipRight = cx + step / 2 + 10;
    const tx = tipRight + TIP_W <= innerW || cx - step / 2 - 10 - TIP_W < 0 ? Math.min(innerW - TIP_W, tipRight) : cx - step / 2 - 10 - TIP_W;
    const go = (mv: typeof bandX, v: number) => {
      if (was.current === null || stillness()) mv.set(v);
      else animate(mv, v, SPRING);
    };
    go(bandX, left);
    go(bandW, right - left);
    go(ringY, Math.max(0, top - 6));
    go(tipX, M.left + tx);
    was.current = at;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, n, step, innerW, seen]);

  const pick = (e: PointerEvent<SVGRectElement>) => {
    const [mx] = d3.pointer(e);
    setAt(Math.max(0, Math.min(n - 1, Math.round(x.invert(mx)))));
  };
  const onKey = (e: KeyboardEvent) => {
    if (!n) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const d = e.key === 'ArrowRight' ? 1 : -1;
      setAt((a) => Math.max(0, Math.min(n - 1, (a ?? (d > 0 ? -1 : n)) + d)));
    }
    if (e.key === 'Escape') setAt(null);
  };

  const cur = at !== null && at < n ? rows[at] : null;
  const curP = at !== null ? paths.pts[at] : null;
  const curTotal = cur ? cur.m + cur.f : 0;

  /* ── the latest hour's values at the right edge, like the occupancy chart.
     Positions follow the drawn (easing) shape; the text is the real value. ── */
  const lastI = n - 1;
  const lastP = lastI >= 0 ? paths.pts[lastI] : null;
  const lastRow = lastI >= 0 ? rows[lastI] : null;
  const showEnd = !cur && seen && lastP && lastRow && lastRow.m + lastRow.f > 0;
  /* tag tops in plot px: female above its point when there is room (under it
     at 100% share), male under the split line, never closer than one tag */
  const TAG_H = 24;
  const fy = lastP ? y(lastP.m + lastP.f) : 0;
  const femaleTop = fy - TAG_H - 8 >= 0 ? fy - TAG_H - 8 : fy + 8;
  const maleTop = lastP ? Math.min(innerH - TAG_H - 2, Math.max(y(lastP.m) + 8, femaleTop + TAG_H + 4)) : 0;
  const endVal = (v: number) => formatNumber(v);
  // each tag's share of that hour, so the percentage matches the number beside it
  const lastTotal = lastRow ? lastRow.m + lastRow.f : 0;
  const endPct = (v: number) => (lastTotal ? Math.round((v / lastTotal) * 100) : 0);
  const nextHour = (label: string) => `${String((Number(label.slice(0, 2)) + 1) % 24).padStart(2, '0')}:00`;
  const fmtY = (v: number) => d3.format('~s')(v);

  return (
    <Card
      expandable
      title="Gender mix"
      info={{
        label: 'What does Gender mix show?',
        content: (
          <>
            The <strong>average number of people inside</strong> each hour, split into <strong>male</strong> (lower band) and{' '}
            <strong>female</strong> (upper band), so the top edge is everyone inside. The tags at the end of the chart give the latest hour: how
            many of each, and their share of that hour. Point at the chart, or use the arrow keys, to read an hour's people and its
            split.
          </>
        ),
      }}
      subtitle="Avg people inside by gender, per hour"
      icon={UsersIcon}
      onRefresh={onRetry}
      refreshing={loading}
      className="gmix"
    >
      <CardState
        loading={loading}
        error={error}
        empty={!open.length}
        onRetry={onRetry}
        minHeight={300}
        skeleton={
          <>
            <SkeletonChart height={210} />
          </>
        }
      >
        <div ref={setRootEl} className="gmix__body" data-scrub={cur ? '' : undefined}>
          {/* ── the one figure: the day's split ── */}
          {/* ── the plot ── */}
          <div
            ref={plotRef}
            className="gmix__plot"
            tabIndex={0}
            role="img"
            aria-label={`Gender mix per hour: on average ${malePct}% male and ${femalePct}% female, about ${formatNumber(avgAll)} people inside. Use the left and right arrow keys to read each hour.`}
            onKeyDown={onKey}
            onBlur={() => setAt(null)}
          >
            {width > 0 && (
              <svg width={width} height={H} aria-hidden>
                <defs>
                  <clipPath id={`${clipId}-band`}>
                    <motion.rect x={bandX} width={bandW} y={0} height={innerH} />
                  </clipPath>
                </defs>
                <g transform={`translate(${M.left},${M.top})`}>
                  {yTicks.map((t) => (
                    <g key={t} transform={`translate(0,${y(t)})`}>
                      <line className="gmix__grid" x2={innerW} />
                      <text className="gmix__tick" x={-10} dy="0.32em" textAnchor="end">
                        {fmtY(t)}
                      </text>
                    </g>
                  ))}
                  {xTicks.map(({ i, label }) => (
                    <text key={i} className="gmix__tick" x={x(i)} y={innerH + 18} textAnchor="middle">
                      {label}
                    </text>
                  ))}

                  {/* base layer: full colour, or stepped back while scrubbing */}
                  <g className="gmix__layer gmix__layer--base">
                    <path className="gmix__area" d={paths.male} style={{ ['--c' as string]: GENDER_COLORS.male }} />
                    <path className="gmix__area" d={paths.female} style={{ ['--c' as string]: GENDER_COLORS.female }} />
                  </g>
                  {/* the hour under the pointer, at full colour, clipped to its band */}
                  {cur && (
                    <g clipPath={`url(#${clipId}-band)`}>
                      <path className="gmix__area" d={paths.male} style={{ ['--c' as string]: GENDER_COLORS.male }} />
                      <path className="gmix__area" d={paths.female} style={{ ['--c' as string]: GENDER_COLORS.female }} />
                    </g>
                  )}
                  <path className="gmix__edge" d={paths.maleEdge} />
                  <path className="gmix__edge gmix__edge--top" d={paths.topEdge} />

                  {/* ring round the column, gliding on a spring */}
                  <motion.rect
                    className="gmix__ring"
                    x={bandX}
                    width={bandW}
                    y={ringY}
                    height={ringH}
                    rx={8}
                  />
                  {cur && curP && (
                    <>
                      <circle className="gmix__point" cx={x(at!)} cy={y(curP.m)} r={4} style={{ stroke: GENDER_COLORS.male }} />
                      <circle className="gmix__point" cx={x(at!)} cy={y(curP.m + curP.f)} r={4} style={{ stroke: GENDER_COLORS.female }} />
                    </>
                  )}

                  {showEnd && (
                    <>
                      <circle className="gmix__end" cx={x(lastI)} cy={y(lastP!.m)} r={4.5} style={{ fill: GENDER_COLORS.male }} />
                      <circle className="gmix__end" cx={x(lastI)} cy={y(lastP!.m + lastP!.f)} r={4.5} style={{ fill: GENDER_COLORS.female }} />
                    </>
                  )}

                  <rect
                    className="gmix__hit"
                    width={innerW}
                    height={innerH}
                    onPointerMove={pick}
                    onPointerDown={pick}
                    onPointerLeave={(e) => {
                      if (e.pointerType === 'mouse') setAt(null);
                    }}
                  />
                </g>
              </svg>
            )}

            {showEnd && width > 0 && (
              <>
                {/* tags sit left of the latest point; near the left edge (e.g. just
                    after midnight, one hour in) they go to its right instead */}
                <span
                  className={`chart-endlabel gmix__endlabel ${x(lastI) < END_TAG_ROOM ? 'gmix__endlabel--after' : ''}`}
                  style={{ left: M.left + x(lastI), top: M.top + femaleTop, background: GENDER_COLORS.female }}
                >
                  {endVal(lastRow!.f)} <small>female</small>
                  <em>{endPct(lastRow!.f)}%</em>
                </span>
                <span
                  className={`chart-endlabel gmix__endlabel ${x(lastI) < END_TAG_ROOM ? 'gmix__endlabel--after' : ''}`}
                  style={{ left: M.left + x(lastI), top: M.top + maleTop, background: GENDER_COLORS.male }}
                >
                  {endVal(lastRow!.m)} <small>male</small>
                  <em>{lastTotal ? 100 - endPct(lastRow!.f) : 0}%</em>
                </span>
              </>
            )}

            <motion.div className="gmix__tip" style={{ x: tipX, width: TIP_W, top: M.top }} aria-hidden>
              {cur && (
                <>
                  <div className="gmix__tip-head">
                    <span>
                      {cur.label} – {nextHour(cur.label)}
                    </span>
                    <b>{formatNumber(curTotal)}</b>
                  </div>
                  {(
                    [
                      ['Male', cur.m, GENDER_COLORS.male],
                      ['Female', cur.f, GENDER_COLORS.female],
                    ] as const
                  ).map(([name, v, c]) => (
                    <div className="gmix__tip-row" key={name}>
                      <i style={{ background: c }} />
                      <span>{name}</span>
                      <b>{formatNumber(v)}</b>
                      <em>{curTotal ? Math.round((v / curTotal) * 100) : 0}%</em>
                    </div>
                  ))}
                </>
              )}
            </motion.div>
          </div>
        </div>
      </CardState>
    </Card>
  );
}

/** Ring height that follows its (spring-driven) top down to the baseline, plus a little air. */
function useMotionValueHeight(top: ReturnType<typeof useMotionValue<number>>, base: number) {
  const h = useMotionValue(0);
  useEffect(() => {
    const update = (t: number) => h.set(Math.max(0, base - t + 4));
    update(top.get());
    return top.on('change', update);
  }, [top, base, h]);
  return h;
}
