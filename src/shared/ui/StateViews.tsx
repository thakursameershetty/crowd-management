import type React from 'react';
import type { ReactNode } from 'react';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { RefreshCWIcon } from '@/shared/icons/animated';
import { AnimatedIconButton } from '@/shared/icons/AnimatedIconButton';

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="state state--error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <AnimatedIconButton icon={RefreshCWIcon} size={16} className="btn btn--ghost btn--sm" onClick={onRetry}>
          Retry
        </AnimatedIconButton>
      )}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="state state--empty">{children}</div>;
}

export function Skeleton({ height = 16, width = '100%', radius, className = '' }: { height?: number | string; width?: number | string; radius?: number | string; className?: string }) {
  return <span className={`skeleton ${className}`} style={{ height, width, borderRadius: radius }} aria-hidden />;
}

/* ══ Shaped skeletons ════════════════════════════════════════════════
   Placeholders in the shape of what is loading, at its size, so nothing
   jumps when the data lands. They wait 150 ms before fading in (see
   .skeleton), so a fast response shows no placeholder at all. */

/** Wraps a skeleton: one "Loading…" for screen readers, the shapes hidden. */
export function SkeletonBlock({ label = 'Loading…', className = '', style, children }: { label?: string; className?: string; style?: React.CSSProperties; children: ReactNode }) {
  return (
    <div className={`skel ${className}`} style={style} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Bars rising from a baseline, for the bar charts. `heights` are 0–1. */
export function SkeletonBars({ heights, gap = 6, minHeight }: { heights: number[]; gap?: number; minHeight?: number }) {
  return (
    <div className="skel-bars" style={{ gridTemplateColumns: `repeat(${heights.length}, 1fr)`, gap, minHeight }} aria-hidden>
      {heights.map((h, i) => (
        <Skeleton key={i} height={`${Math.round(h * 100)}%`} radius="99px 99px 3px 3px" />
      ))}
    </div>
  );
}

/** A placeholder in any drawn shape: the shared shimmer, cut to the SVG that
    `draw(w, h)` returns (markup in px at the element's measured size, so
    strokes and dots keep their real thickness). Anything opaque shows;
    `opacity` in the markup gives a fainter part, such as an area under a line. */
export function SkeletonShape({ height, draw, className = '', style }: { height: number | string; draw: (w: number, h: number) => string; className?: string; style?: React.CSSProperties }) {
  const [ref, { width: w, height: h }] = useElementSize<HTMLSpanElement>();
  const url =
    w > 0 && h > 0
      ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${draw(w, h)}</svg>`)}")`
      : undefined;
  return (
    <span
      ref={ref}
      className={`skeleton skel-shape ${className}`}
      style={{ height, width: '100%', borderRadius: 0, WebkitMaskImage: url, maskImage: url, visibility: url ? undefined : 'hidden', ...style }}
      aria-hidden
    />
  );
}

/** SVG path through points with a smooth (Catmull-Rom) curve. */
export function smoothPath(pts: [number, number][]): string {
  if (!pts.length) return '';
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/* a day's curve, as fractions of the plot (0 = top): quiet night, a morning
   rise, a dip, an evening peak */
const DAY_CURVE = [0.86, 0.84, 0.7, 0.42, 0.34, 0.5, 0.44, 0.24, 0.3, 0.46];
const PREV_CURVE = [0.9, 0.86, 0.76, 0.5, 0.42, 0.52, 0.5, 0.34, 0.38, 0.52];

/** A line / area chart: y labels with grid lines, a line with a soft area
    under it (and a dashed comparison line with `compare`), x labels. */
export function SkeletonChart({ height = 260, legend = false, compare = false, yTicks = 5, xTicks = 7 }: { height?: number; legend?: boolean; compare?: boolean; yTicks?: number; xTicks?: number }) {
  return (
    <div className="skel-chart" aria-hidden>
      <div className="skel-chart__plot" style={{ height }}>
        <div className="skel-chart__grid">
          {Array.from({ length: yTicks }, (_, i) => (
            <div key={i} className="skel-chart__row">
              <Skeleton height={8} width={22} />
              <i />
            </div>
          ))}
        </div>
        <SkeletonShape
          className="skel-chart__line"
          height="auto"
          style={{ width: 'auto' }}
          draw={(w, h) => {
            const at = (c: number[]) => c.map((f, i) => [4 + (i / (c.length - 1)) * (w - 8), 6 + f * (h - 12)] as [number, number]);
            const line = smoothPath(at(DAY_CURVE));
            return (
              `<path d='${line} V${h} H4 Z' opacity='0.35'/>` +
              (compare ? `<path d='${smoothPath(at(PREV_CURVE))}' fill='none' stroke='black' stroke-width='2' stroke-dasharray='5 5' opacity='0.7'/>` : '') +
              `<path d='${line}' fill='none' stroke='black' stroke-width='3' stroke-linecap='round'/>`
            );
          }}
        />
      </div>
      <div className="skel-chart__x">
        {Array.from({ length: xTicks }, (_, i) => (
          <Skeleton key={i} height={8} width={30} />
        ))}
      </div>
      {legend && (
        <div className="skel-chart__legend">
          <Skeleton height={8} width={70} />
          <Skeleton height={8} width={56} />
        </div>
      )}
    </div>
  );
}
