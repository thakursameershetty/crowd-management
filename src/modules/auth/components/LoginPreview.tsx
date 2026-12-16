import { useEffect, useState } from 'react';
import { stillness } from '@/shared/ui/RollingCounter';
import { RollingNumber } from '@/shared/ui/RollingNumber';
import { DeltaBadge } from '@/shared/ui/DeltaBadge';
import { RadioIcon, UserPlusIcon, GaugeIcon } from '@/shared/icons/animated';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';

/* ══ Login preview ═════════════════════════════════════════
   The sign-in page's showcase: small versions of the dashboard's own cards,
   drawn the way the dashboard draws them now —
   - Live occupancy: the number, in / out / net, and a row per security zone;
   - Footfall: the 7-day line with a dashed average and today's point;
   - Popular times: the 24-hour clock, "now" in solid blue.

   It is decoration (aria-hidden): the numbers are illustrative and drift a
   little every few seconds the way a live feed would. Under reduced motion
   they stand still. */

const TICK_MS = 2600;
const WEEK = [8920, 9310, 8840, 9150, 10920, 11410, 9420]; // last = today so far
const HOURS = [4, 3, 2, 2, 3, 8, 18, 30, 42, 50, 56, 61, 70, 66, 60, 64, 78, 92, 100, 88, 70, 46, 24, 12];
const LIVE_HOUR = 17;
const ZONES = ['high', 'medium', 'low'] as const;
const ZONE_LABEL = { high: 'High security', medium: 'Medium security', low: 'Low security' };

const drift = (v: number, spread: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, Math.round(v + (Math.random() - 0.48) * spread)));

/* ── the mini clock: one wedge per hour, outer corners rounded ── */
const S = 118;
const C = S / 2;
const R_IN = 22;
const R_MAX = 52;
const pt = (r: number, a: number) => [C + r * Math.sin(a), C - r * Math.cos(a)] as const;
function wedge(r1: number, a0: number, a1: number) {
  const k = Math.min(3, (a1 - a0) * r1 * 0.4, r1 - R_IN);
  const d = k / r1;
  const f = (n: number) => n.toFixed(2);
  const [ax, ay] = pt(R_IN, a0);
  const [bx, by] = pt(r1 - k, a0);
  const [cx, cy] = pt(r1, a0);
  const [dx, dy] = pt(r1, a0 + d);
  const [ex, ey] = pt(r1, a1 - d);
  const [gx, gy] = pt(r1, a1);
  const [hx, hy] = pt(r1 - k, a1);
  const [ix, iy] = pt(R_IN, a1);
  return `M${f(ax)} ${f(ay)}L${f(bx)} ${f(by)}Q${f(cx)} ${f(cy)} ${f(dx)} ${f(dy)}A${r1} ${r1} 0 0 1 ${f(ex)} ${f(ey)}Q${f(gx)} ${f(gy)} ${f(hx)} ${f(hy)}L${f(ix)} ${f(iy)}A${R_IN} ${R_IN} 0 0 0 ${f(ax)} ${f(ay)}Z`;
}

/* ── the mini footfall line ── */
const LW = 160;
const LH = 54;
function weekPath(values: number[]) {
  // zoomed to the week's range, like the dashboard's line
  const lo = Math.min(...values) * 0.92;
  const hi = Math.max(...values) * 1.04;
  const x = (i: number) => 6 + (i / (values.length - 1)) * (LW - 12);
  const y = (v: number) => LH - 4 - ((v - lo) / (hi - lo)) * (LH - 12);
  return { x, y, avg: y(values.slice(0, -1).reduce((a, b) => a + b, 0) / (values.length - 1)) };
}

export function LoginPreview() {
  const [zones, setZones] = useState({ high: 182, medium: 341, low: 761 });
  const [flow, setFlow] = useState({ in: 26, out: 21 });
  const [footfall, setFootfall] = useState(9420);
  const occ = zones.high + zones.medium + zones.low;
  const icon = useIconAnimation();
  const radio = useIconAnimation();
  const gauge = useIconAnimation();

  useEffect(() => {
    if (stillness()) return;
    const id = window.setInterval(() => {
      if (document.hidden) return; // decorative: nothing to do while nobody is looking
      setZones((z) => ({ high: drift(z.high, 8, 150, 220), medium: drift(z.medium, 12, 300, 380), low: drift(z.low, 18, 700, 820) }));
      setFlow((f) => ({ in: drift(f.in, 6, 12, 40), out: drift(f.out, 6, 10, 38) }));
      setFootfall((f) => f + Math.round(2 + Math.random() * 7));
      radio.start();
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [radio]);

  const net = flow.in - flow.out;
  const week = [...WEEK.slice(0, -1), footfall];
  const g = weekPath(week);
  const points = week.map((v, i) => [g.x(i), g.y(v)] as const);
  const solid = points.slice(0, -1).map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
  const [px, py] = points[points.length - 2];
  const [tx, ty] = points[points.length - 1];

  return (
    <div className="lp" aria-hidden>
      {/* live occupancy: the number and flow | a row per security zone */}
      <div className="lp__hero">
        <div className="lp__row">
          <span className="lp__eyebrow">Live occupancy</span>
          <span className="lp__live">
            <RadioIcon {...radio.icon} size={14} />
            Live
          </span>
        </div>
        <div className="lp__cols">
          <div className="lp__main">
            <p className="lp__big">
              <RollingNumber value={occ} /> <span className="lp__unit">people</span>
            </p>
            <div className="lp__flow">
              <span>
                In <strong><RollingNumber value={flow.in} /></strong>
              </span>
              <span>
                Out <strong><RollingNumber value={flow.out} /></strong>
              </span>
              <span>
                Net <strong>{net > 0 ? '+' : net < 0 ? '−' : ''}<RollingNumber value={Math.abs(net)} /></strong>
              </span>
            </div>
          </div>
          <div className="lp__zones">
            {ZONES.map((k) => (
              <div key={k} className="lp__zone">
                <i className={`lp__dot lp__seg--${k}`} />
                <span className="lp__zone-name">{ZONE_LABEL[k]}</span>
                <strong><RollingNumber value={zones[k]} /></strong>
                <span className="lp__track">
                  <i className={`lp__seg--${k}`} style={{ width: `${Math.round((zones[k] / occ) * 100)}%` }} />
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="lp__pair">
        {/* footfall: the 7-day line */}
        <div className="lp__card" onPointerEnter={icon.start}>
          <div className="lp__head">
            <span className="lp__tile">
              <UserPlusIcon {...icon.icon} size={15} />
            </span>
            <span>Footfall</span>
          </div>
          <div className="lp__value">
            <RollingNumber value={footfall} />
            <DeltaBadge change={12.4} />
          </div>
          <svg className="lp__line" viewBox={`0 0 ${LW} ${LH}`} preserveAspectRatio="none">
            <line className="lp__avg" x1={0} x2={LW} y1={g.avg} y2={g.avg} />
            <path className="lp__line-path" d={solid} />
            <line className="lp__line-today" x1={px} y1={py} x2={tx} y2={ty} />
            {points.slice(0, -1).map(([x, y], i) => (
              <circle key={i} className="lp__pt" cx={x} cy={y} r={2.6} />
            ))}
            <circle className="lp__halo" cx={tx} cy={ty} r={6} />
            <circle className="lp__pt lp__pt--today" cx={tx} cy={ty} r={3} />
          </svg>
        </div>

        {/* popular times: the 24-hour clock */}
        <div className="lp__card lp__card--clock" onPointerEnter={gauge.start}>
          <div className="lp__head">
            <span className="lp__tile">
              <GaugeIcon {...gauge.icon} size={15} />
            </span>
            <span>Popular times</span>
            <span className="lp__verdict">Busier than usual</span>
          </div>
          <svg className="lp__clock" viewBox={`0 0 ${S} ${S}`}>
            <circle className="lp__ring" cx={C} cy={C} r={R_IN} />
            {HOURS.map((h, i) => {
              const a0 = (i / 24) * Math.PI * 2 + 0.025;
              const a1 = ((i + 1) / 24) * Math.PI * 2 - 0.025;
              const r1 = R_IN + 3 + (h / 100) * (R_MAX - R_IN - 3);
              return <path key={i} className={i === LIVE_HOUR ? 'is-now' : i > LIVE_HOUR ? 'is-later' : 'is-past'} d={wedge(r1, a0, a1)} />;
            })}
            <text className="lp__hub" x={C} y={C + 1} textAnchor="middle" dominantBaseline="middle">
              now
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
}
