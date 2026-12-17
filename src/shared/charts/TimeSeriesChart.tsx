import * as d3 from 'd3';
import { useId, useMemo, useState, type PointerEvent } from 'react';
import { useElementWidth } from './useElementWidth';
import { mouseOnly } from '@/shared/lib/pointer';

export interface Series {
  key: string;
  name: string;
  color: string;
  /** Dashed line, no fill — used for comparison series. */
  dashed?: boolean;
  /** Gradient fill under the line. */
  area?: boolean;
}

export type Row = { label: string } & Record<string, number | string | null>;

interface TimeSeriesChartProps {
  data: Row[];
  series: Series[];
  height?: number;
  formatValue?: (n: number) => string;
  ariaLabel: string;
  /** Series key whose latest point gets a pulsing marker + value label (live data). */
  endMarker?: string;
  showLegend?: boolean;
}

const MARGIN = { top: 12, right: 16, bottom: 28, left: 44 };
const fmtDefault = d3.format(',');

/**
 * Multi-series line/area chart drawn with D3 scales and shape generators.
 * React renders the SVG; D3 does the maths (scales, ticks, curves, hit-testing).
 */
export function TimeSeriesChart({
  data,
  series,
  height = 300,
  formatValue = fmtDefault,
  ariaLabel,
  endMarker,
  showLegend = true,
}: TimeSeriesChartProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gradientPrefix = useId().replace(/:/g, '');

  const innerW = Math.max(0, width - MARGIN.left - MARGIN.right);
  const innerH = height - MARGIN.top - MARGIN.bottom;

  const { x, y, yTicks, xTicks, paths } = useMemo(() => {
    const n = data.length;
    const x = d3.scaleLinear().domain([0, Math.max(1, n - 1)]).range([0, innerW]);
    const values = data.flatMap((r) => series.map((s) => r[s.key])).filter((v): v is number => typeof v === 'number');
    const y = d3
      .scaleLinear()
      .domain([0, d3.max(values) || 1])
      .nice(5)
      .range([innerH, 0]);

    // Thin x labels so they never overlap.
    const step = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(innerW / 58))));
    const xTicks = data.map((r, i) => ({ i, label: r.label })).filter(({ i }) => i % step === 0);

    const point = (key: string) => data.map((r, i) => [i, r[key]] as [number, number | null]);
    const defined = (p: [number, number | null]) => typeof p[1] === 'number';
    const line = d3
      .line<[number, number | null]>()
      .defined(defined)
      .x((p) => x(p[0]))
      .y((p) => y(p[1] as number))
      .curve(d3.curveMonotoneX);
    const area = d3
      .area<[number, number | null]>()
      .defined(defined)
      .x((p) => x(p[0]))
      .y0(innerH)
      .y1((p) => y(p[1] as number))
      .curve(d3.curveMonotoneX);

    const paths = series.map((s) => ({
      ...s,
      line: line(point(s.key)) ?? '',
      area: s.area ? (area(point(s.key)) ?? '') : '',
    }));
    return { x, y, yTicks: y.ticks(5), xTicks, paths };
  }, [data, series, innerW, innerH]);

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const [mx] = d3.pointer(e);
    const i = Math.round(x.invert(mx));
    setHover(Math.min(data.length - 1, Math.max(0, i)));
  };

  // Latest defined point of the `endMarker` series.
  const endIndex = endMarker ? data.findLastIndex((r) => typeof r[endMarker] === 'number') : -1;
  const endSeries = series.find((s) => s.key === endMarker);
  const end =
    endIndex >= 0 && endSeries
      ? { x: x(endIndex), y: y(data[endIndex][endMarker!] as number), value: data[endIndex][endMarker!] as number, color: endSeries.color }
      : null;

  const hoverRow = hover != null ? data[hover] : null;
  const hoverX = hover != null ? x(hover) : 0;
  // the readout sits beside the point on whichever side has room; on a narrow
  // chart (phones) where neither does, it is kept inside the chart's edges
  const TIP_W = 180;
  const plotW = innerW + MARGIN.left + MARGIN.right;
  const px = MARGIN.left + hoverX;
  const tipLeft =
    px + 12 + TIP_W <= plotW ? px + 12 : px - 12 - TIP_W >= 0 ? px - 12 - TIP_W : Math.min(Math.max(px - TIP_W / 2, 0), plotW - TIP_W);

  return (
    <div className="ts-chart">
      <div ref={ref} className="ts-chart__plot" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={ariaLabel}>
            <defs>
              {paths
                .filter((p) => p.area)
                .map((p) => (
                  <linearGradient key={p.key} id={`${gradientPrefix}-${p.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={p.color} stopOpacity={0.24} />
                    <stop offset="100%" stopColor={p.color} stopOpacity={0} />
                  </linearGradient>
                ))}
            </defs>
            <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
              {/* Grid + y axis */}
              {yTicks.map((t) => (
                <g key={t} transform={`translate(0,${y(t)})`}>
                  <line className="ts-chart__grid" x2={innerW} />
                  <text className="ts-chart__tick" x={-10} dy="0.32em" textAnchor="end">
                    {d3.format('~s')(t)}
                  </text>
                </g>
              ))}
              {/* X axis labels */}
              {xTicks.map(({ i, label }) => (
                <text key={i} className="ts-chart__tick" x={x(i)} y={innerH + 18} textAnchor="middle">
                  {label}
                </text>
              ))}

              {/* Series */}
              {paths.map((p) => (
                <g key={p.key}>
                  {p.area && <path d={p.area} fill={`url(#${gradientPrefix}-${p.key})`} />}
                  <path
                    className="ts-chart__line"
                    d={p.line}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={p.dashed ? 1.5 : 2.25}
                    strokeDasharray={p.dashed ? '5 4' : undefined}
                  />
                </g>
              ))}

              {/* Live end-point */}
              {end && hover == null && (
                <g transform={`translate(${end.x},${end.y})`}>
                  <circle className="ts-chart__pulse" r={4} fill={end.color} />
                  <circle r={4.5} fill={end.color} stroke="#fff" strokeWidth={2} />
                </g>
              )}

              {/* Hover crosshair + points */}
              {hoverRow && (
                <g className="ts-chart__hover" transform={`translate(${hoverX},0)`}>
                  <line y2={innerH} />
                  {series.map((s) =>
                    typeof hoverRow[s.key] === 'number' ? (
                      <circle key={s.key} cy={y(hoverRow[s.key] as number)} r={4} fill="#fff" stroke={s.color} strokeWidth={2} />
                    ) : null,
                  )}
                </g>
              )}

              {/* Hit area */}
              <rect
                width={innerW}
                height={innerH}
                fill="transparent"
                onPointerMove={onMove}
                // touch: a tap picks a point (no pointermove without a drag), and it stays
                onPointerDown={onMove}
                onPointerLeave={mouseOnly(() => setHover(null))}
              />
            </g>
          </svg>
        )}

        {end && hover == null && (
          <span
            className="chart-endlabel"
            style={{ left: MARGIN.left + end.x, top: MARGIN.top + end.y }}
          >
            {formatValue(end.value)}
          </span>
        )}

        {hoverRow && (
          <div
            className="chart-tooltip"
            style={{
              left: tipLeft,
              top: MARGIN.top,
              width: TIP_W,
            }}
          >
            <strong>{hoverRow.label}</strong>
            {series.map((s) => (
              <span key={s.key} className="chart-tooltip__row">
                <i style={{ background: s.color }} />
                {s.name}
                <b>{typeof hoverRow[s.key] === 'number' ? formatValue(hoverRow[s.key] as number) : '—'}</b>
              </span>
            ))}
          </div>
        )}
      </div>

      {showLegend && (
      <ul className="chart-legend">
        {series.map((s) => (
          <li key={s.key}>
            <span
              className={`chart-legend__line ${s.dashed ? 'chart-legend__line--dashed' : ''}`}
              style={{ borderColor: s.color }}
            />
            {s.name}
          </li>
        ))}
      </ul>
      )}
    </div>
  );
}
