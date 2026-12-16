import * as d3 from 'd3';
import { useMemo, useState, type ReactNode } from 'react';

export interface Slice {
  name: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  data: Slice[];
  size?: number;
  /** Content in the hole; receives the hovered slice (or null). */
  center?: (active: Slice | null) => ReactNode;
  ariaLabel: string;
}

/** Donut chart built with d3.pie + d3.arc. Hovering a slice lifts it. */
export function DonutChart({ data, size = 200, center, ariaLabel }: DonutChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const radius = size / 2;

  const arcs = useMemo(() => {
    const pie = d3
      .pie<Slice>()
      .sort(null)
      .value((d) => d.value)
      .padAngle(0.02);
    return pie(data);
  }, [data]);

  const arc = d3
    .arc<d3.PieArcDatum<Slice>>()
    .innerRadius(radius * 0.68)
    .cornerRadius(3);

  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} role="img" aria-label={ariaLabel}>
        <g transform={`translate(${radius},${radius})`}>
          {arcs.map((a, i) => (
            <path
              key={a.data.name}
              className="donut__slice"
              d={arc.outerRadius(active === i ? radius : radius - 6)(a) ?? ''}
              fill={a.data.color}
              opacity={active == null || active === i ? 1 : 0.45}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
            />
          ))}
        </g>
      </svg>
      {center && <div className="donut__center">{center(active != null ? data[active] : null)}</div>}
    </div>
  );
}
