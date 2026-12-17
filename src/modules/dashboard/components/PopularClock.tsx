import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { hapticTick } from '@/shared/lib/pointer';

/* ══ Popular times as a 24-hour clock ══════════════════════════════
   Each hour is a wedge around the dial (00:00 at the top, clockwise),
   reaching out as far as the hour was busy. The same colour language as
   the bars: blue for hours that happened, red for now, pale blue for the
   usual still to come. A grey outline traces a usual day behind them, and
   a red hand points at the current minute. The middle of the dial holds
   the headline number, and shows the hour being pointed at instead. */

export type ClockKind = 'actual' | 'live' | 'forecast' | 'usual';
export interface ClockHour {
  hour: string;
  kind: ClockKind;
  value: number;
  usual: number;
}

interface PopularClockProps {
  hours: ClockHour[];
  /** Draw the usual day as an outline behind the wedges. */
  showUsual: boolean;
  /** The live hand: hour index plus the fraction of the hour gone (today only). */
  nowAt: number | null;
  /** Mark this hour as the peak (past day / another weekday). */
  peakIndex: number | null;
  /** The busiest hour on the dial: an amber outline and a dot on the rim. */
  topIndex?: number | null;
  hover: number | null;
  onHover: (i: number | null) => void;
  /** What the middle of the dial says when nothing is pointed at. */
  hub: { value: ReactNode; label: string };
  /** …and when an hour is. */
  hoverHub: (i: number) => { value: ReactNode; label: string };
  ariaLabel: string;
}

const TAU = Math.PI * 2;
/** Angle (radians, 0 = 12 o'clock, clockwise) for a position in hours. */
const angleAt = (h: number) => (h / 24) * TAU;
const pt = (c: number, r: number, a: number) => [c + r * Math.sin(a), c - r * Math.cos(a)] as const;

/** An annular wedge from r0 to r1 between angles a0 and a1. */
function wedge(c: number, r0: number, r1: number, a0: number, a1: number) {
  const [x0, y0] = pt(c, r1, a0);
  const [x1, y1] = pt(c, r1, a1);
  const [x2, y2] = pt(c, r0, a1);
  const [x3, y3] = pt(c, r0, a0);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r1} ${r1} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}A${r0} ${r0} 0 0 0 ${x3.toFixed(2)} ${y3.toFixed(2)}Z`;
}

/**
 * A wedge with its OUTER corners rounded (radius `rr`) and its inner edge flat:
 * curvy at the top, square where it meets the hub.
 */
function roundedWedge(c: number, r0: number, r1: number, a0: number, a1: number, rr: number) {
  // keep the rounding within the wedge: no more than half its width or its length
  const width = (a1 - a0) * r1;
  const k = Math.max(0, Math.min(rr, width / 2, r1 - r0));
  if (k < 0.5) return wedge(c, r0, r1, a0, a1);
  const d = k / r1; // the rounding, as an angle on the outer arc
  const f = (n: number) => n.toFixed(2);
  const [ax, ay] = pt(c, r0, a0); // inner, start side
  const [bx, by] = pt(c, r1 - k, a0); // up the start edge, to where the curve begins
  const [cx0, cy0] = pt(c, r1, a0); // the corner the curve rounds off
  const [dx, dy] = pt(c, r1, a0 + d); // onto the outer arc
  const [ex, ey] = pt(c, r1, a1 - d); // along the arc
  const [gx, gy] = pt(c, r1, a1); // the other corner
  const [hx, hy] = pt(c, r1 - k, a1); // down the end edge
  const [ix, iy] = pt(c, r0, a1); // inner, end side
  return (
    `M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}Q${f(cx0)} ${f(cy0)} ${f(dx)} ${f(dy)}` +
    `A${r1} ${r1} 0 0 1 ${f(ex)} ${f(ey)}Q${f(gx)} ${f(gy)} ${f(hx)} ${f(hy)}` +
    `L${f(ix)} ${f(iy)}A${r0} ${r0} 0 0 0 ${f(ax)} ${f(ay)}Z`
  );
}

/* ══ The placeholder dial ══
   Same geometry as the clock: the rings, the hour ticks, label stubs at 00/06/
   12/18, a wedge per hour in a typical day's shape, and the hub's number. */
const SKEL_HOURS = [0.18, 0.12, 0.08, 0.06, 0.06, 0.1, 0.2, 0.36, 0.52, 0.62, 0.7, 0.78, 0.86, 0.8, 0.72, 0.7, 0.76, 0.88, 0.96, 0.9, 0.74, 0.56, 0.4, 0.26];
export function drawClockSkeleton(S: number) {
  const c = S / 2;
  const rTick = c - 24;
  const rMax = rTick - 7;
  const rIn = S * 0.25;
  const gap = 0.022;
  const f = (n: number) => n.toFixed(1);
  let out = `<circle cx='${c}' cy='${c}' r='${rTick}' fill='none' stroke='black' stroke-width='1.5' opacity='0.6'/>`;
  out += `<circle cx='${c}' cy='${c}' r='${rIn}' fill='none' stroke='black' stroke-width='1.5' opacity='0.6'/>`;
  for (let i = 0; i < 24; i++) {
    const major = i % 6 === 0;
    const [x0, y0] = pt(c, rTick, angleAt(i));
    const [x1, y1] = pt(c, rTick + (major ? 5 : 2.5), angleAt(i));
    out += `<line x1='${f(x0)}' y1='${f(y0)}' x2='${f(x1)}' y2='${f(y1)}' stroke='black' stroke-width='1.5' opacity='0.6'/>`;
    const r1 = rIn + Math.max(3, SKEL_HOURS[i] * (rMax - rIn));
    out += `<path d='${roundedWedge(c, rIn, r1, angleAt(i) + gap, angleAt(i + 1) - gap, 5)}'/>`;
  }
  // label stubs, where "00", "06", "12" and "18" will be
  const r = rTick + 11;
  for (const h of [0, 6, 12, 18]) {
    const [x, y] = pt(c, r, angleAt(h));
    const lx = h === 6 ? x : h === 18 ? x - 14 : x - 7;
    const ly = h === 0 ? y - 9 : h === 12 ? y + 1 : y - 4;
    out += `<rect x='${f(lx)}' y='${f(ly)}' width='14' height='8' rx='3'/>`;
  }
  // the hub: the number and its label
  out += `<rect x='${f(c - 22)}' y='${f(c - 16)}' width='44' height='20' rx='6'/>`;
  out += `<rect x='${f(c - 26)}' y='${f(c + 10)}' width='52' height='7' rx='3' opacity='0.7'/>`;
  return out;
}

export function PopularClock({ hours, showUsual, nowAt, peakIndex, topIndex = null, hover, onHover, hub, hoverHub, ariaLabel }: PopularClockProps) {
  const [boxRef, { width }] = useElementSize<HTMLDivElement>();
  const [svgEl, setSvgEl] = useState<SVGSVGElement | null>(null);
  const [seen, setSeen] = useState(false);
  // the forecast's stripes: a pattern unique to this dial
  const hatchId = `ptc-hatch-${useId().replace(/:/g, '')}`;

  /* grow in once, the first time the dial is on screen */
  useEffect(() => {
    if (!svgEl || seen) return;
    if (typeof IntersectionObserver === 'undefined') return setSeen(true);
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.3 });
    io.observe(svgEl);
    return () => io.disconnect();
  }, [svgEl, seen]);

  const S = Math.max(200, Math.min(width || 240, 300));
  const c = S / 2;
  const rTick = c - 24; // outer tick ring (leaves room for the side labels)
  const LABEL_GAP = 6; // between a major tick's end and its label
  const rMax = rTick - 7; // the busiest hour reaches here (clear of the now marker)
  const rIn = S * 0.25; // the hub
  const span = rMax - rIn;
  const max = Math.max(1, ...hours.map((h) => Math.max(h.value, h.usual)));
  const rOf = (v: number) => rIn + (v > 0 ? Math.max(3, (v / max) * span) : 0);
  const gap = 0.022; // radians between neighbouring wedges
  const ROUND = 5; // px: how round each wedge's outer corners are

  /* the usual day: a closed outline through each hour's middle */
  const usualPath = showUsual
    ? hours
        .map((h, i) => {
          const [x, y] = pt(c, rOf(h.usual) || rIn, angleAt(i + 0.5));
          return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join('') + 'Z'
    : null;

  const onKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (d) {
      e.preventDefault();
      onHover(((hover ?? (nowAt != null ? Math.floor(nowAt) : 0)) + d + 24) % 24);
    } else if (e.key === 'Escape') onHover(null);
  };

  /* Scrubbing: press on the ring and drag around it; the hour follows the
     pointer by its angle (clockwise from 12 o'clock), so a finger can sweep
     through the day hour by hour. A mouse simply points. The selection stays
     after a touch ends (see mouseOnly on leave). */
  const scrub = useRef<{ id: number; touch: boolean } | null>(null);
  const lastHour = useRef<number | null>(null);
  const locate = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * S - c;
    const y = ((e.clientY - box.top) / box.height) * S - c;
    let a = Math.atan2(x, -y);
    if (a < 0) a += TAU;
    return { hour: Math.min(hours.length - 1, Math.floor((a / TAU) * hours.length)), dist: Math.hypot(x, y) };
  };
  const pick = (hour: number) => {
    if (hour === lastHour.current) return;
    lastHour.current = hour;
    onHover(hour);
    if (scrub.current?.touch) hapticTick();
  };
  const onRing = (dist: number) => dist >= rIn - 6 && dist <= rTick + 14;
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    const { hour, dist } = locate(e);
    if (!onRing(dist)) return;
    scrub.current = { id: e.pointerId, touch: e.pointerType !== 'mouse' };
    e.currentTarget.setPointerCapture(e.pointerId);
    lastHour.current = null;
    pick(hour);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const { hour, dist } = locate(e);
    // dragging: follow anywhere (the angle is unreliable only right at the centre)
    if (scrub.current?.id === e.pointerId) return dist > 10 && pick(hour);
    if (e.pointerType === 'mouse' && onRing(dist)) pick(hour);
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    if (scrub.current?.id !== e.pointerId) return;
    scrub.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  // a touch drag that starts on the ring scrubs instead of scrolling the page
  useEffect(() => {
    if (!svgEl) return;
    const stop = (e: TouchEvent) => {
      if (scrub.current) e.preventDefault();
    };
    svgEl.addEventListener('touchmove', stop, { passive: false });
    return () => svgEl.removeEventListener('touchmove', stop);
  }, [svgEl]);

  const shown = hover != null ? hoverHub(hover) : hub;
  const hand = nowAt != null ? angleAt(nowAt) : null;

  return (
    <div ref={boxRef} className="ptc">
      <div className="ptc__dial" style={{ width: S, height: S }}>
        <svg
          ref={setSvgEl}
          width={S}
          height={S}
          viewBox={`0 0 ${S} ${S}`}
          className="ptc__svg"
          data-seen={seen || undefined}
          data-live={nowAt != null || undefined}
          data-peak={peakIndex != null || undefined}
          data-hovering={hover != null || undefined}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onKeyDown={onKey}
          onBlur={() => onHover(null)}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onPointerLeave={(e) => {
            // a finger "leaves" as it lifts: only a mouse clears the selection
            if (e.pointerType !== 'mouse') return;
            lastHour.current = null;
            onHover(null);
          }}
        >
          {/* stripes for the usual still to come: solid = happened, striped = expected */}
          <defs>
            <pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect className="ptc__hatch-bg" width="5" height="5" />
              <line className="ptc__hatch-line" x1="0" y1="0" x2="0" y2="5" />
            </pattern>
          </defs>
          {/* rings: the hub, and the outer track with a tick per hour */}
          <circle className="ptc__ring" cx={c} cy={c} r={rIn} />
          <circle className="ptc__ring ptc__ring--mid" cx={c} cy={c} r={rIn + span / 2} />
          <circle className="ptc__ring" cx={c} cy={c} r={rTick} />
          {hours.map((_, i) => {
            const major = i % 6 === 0;
            const [x0, y0] = pt(c, rTick, angleAt(i));
            const [x1, y1] = pt(c, rTick + (major ? 5 : 2.5), angleAt(i));
            return <line key={i} className={`ptc__tick ${major ? 'is-major' : ''}`} x1={x0} y1={y0} x2={x1} y2={y1} />;
          })}
          {/* each label sits just outside its tick, anchored away from the dial,
              so "06" and "18" never run into the tick beside them */}
          {[0, 6, 12, 18].map((h) => {
            const r = rTick + 5 + LABEL_GAP;
            const [x, y] = pt(c, r, angleAt(h));
            const anchor = h === 6 ? 'start' : h === 18 ? 'end' : 'middle';
            const dy = h === 0 ? '-0.1em' : h === 12 ? '0.8em' : '0.35em';
            return (
              <text key={h} className="ptc__label" x={x} y={y} dy={dy} textAnchor={anchor}>
                {String(h).padStart(2, '0')}
              </text>
            );
          })}

          {/* the usual day, behind */}
          {usualPath && <path className="ptc__usual" d={usualPath} />}

          {/* the hours */}
          {hours.map((h, i) => {
            const a0 = angleAt(i) + gap;
            const a1 = angleAt(i + 1) - gap;
            const r1 = rOf(h.value);
            const ghost = h.kind === 'live' && h.usual > 0 ? rOf(h.usual) : 0;
            return (
              <g key={h.hour} className={`ptc__hour ptc__hour--${h.kind} ${hover === i ? 'is-hover' : ''} ${peakIndex === i ? 'is-peak' : ''} ${topIndex === i ? 'is-top' : ''}`} style={{ ['--i' as string]: i }}>
                {/* empty hours keep a faint slot, so the dial reads as a whole day */}
                <path className="ptc__slot" d={wedge(c, rIn, rIn + 3, a0, a1)} />
                {ghost > 0 && <path className="ptc__ghost" d={roundedWedge(c, rIn, ghost, a0, a1, ROUND)} />}
                {r1 > rIn && (
                  <path
                    className="ptc__wedge"
                    d={roundedWedge(c, rIn, r1, a0, a1, ROUND)}
                    style={h.kind === 'forecast' ? { fill: `url(#${hatchId})` } : undefined}
                  />
                )}
                {/* the hit area: the whole slice, hub to rim */}
                <path className="ptc__hit" d={wedge(c, rIn - 6, rTick + 6, angleAt(i), angleAt(i + 1))} />
              </g>
            );
          })}

          {/* the busiest hour: an amber dot on the rim at its middle */}
          {topIndex != null && (
            <circle className="ptc__top" cx={pt(c, rTick, angleAt(topIndex + 0.5))[0]} cy={pt(c, rTick, angleAt(topIndex + 0.5))[1]} r={4}>
              <title>{`Busiest hour: ${hours[topIndex].hour}`}</title>
            </circle>
          )}

          {/* now: a short red marker on the rim, outside the hours, so it never covers one */}
          {hand != null && (
            <g className="ptc__hand">
              <line x1={pt(c, rTick - 3, hand)[0]} y1={pt(c, rTick - 3, hand)[1]} x2={pt(c, rTick + 5, hand)[0]} y2={pt(c, rTick + 5, hand)[1]} />
              <circle className="ptc__pulse" cx={pt(c, rTick + 5, hand)[0]} cy={pt(c, rTick + 5, hand)[1]} r={4} />
              <circle cx={pt(c, rTick + 5, hand)[0]} cy={pt(c, rTick + 5, hand)[1]} r={3.5} />
            </g>
          )}
        </svg>

        {/* the hub: HTML over the dial, so the number can roll */}
        <div className="ptc__hub" style={{ width: rIn * 2 - 12 }} aria-hidden>
          <strong>{shown.value}</strong>
          <span>{shown.label}</span>
        </div>
      </div>
    </div>
  );
}
