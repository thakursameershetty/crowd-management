import type { ReactNode } from 'react';
import { Skeleton, SkeletonBars, SkeletonBlock, SkeletonChart } from './StateViews';

/* ══ Page skeletons ═════════════════════════════════════════════════
   Shown while the site list loads (first paint after sign-in) and while a
   page's code is fetched: the page's own grid of cards, in outline, so the
   real cards land in the same places. */

/** A card's head: icon tile, title and subtitle. */
function SkelCard({ className = '', children, minHeight }: { className?: string; children?: ReactNode; minHeight?: number }) {
  return (
    <div className={`card skel-card ${className}`} style={{ minHeight }}>
      <div className="skel-card__head">
        <Skeleton height={40} width={40} radius={12} />
        <div className="skel-card__titles">
          <Skeleton height={12} width="44%" />
          <Skeleton height={10} width="62%" />
        </div>
      </div>
      {children}
    </div>
  );
}

function MetricSkel() {
  return (
    <SkelCard className="skel-card--fill">
      <Skeleton height={40} width="46%" />
      <Skeleton height={10} width="64%" />
      <SkeletonBars heights={[0.55, 0.62, 0.5, 0.68, 0.84, 0.76, 0.46]} minHeight={90} />
    </SkelCard>
  );
}

export function DashboardSkeleton() {
  return (
    <SkeletonBlock label="Loading the overview…" className="skel-page">
      <div className="bento">
        <div className="bento__hero">
          <div className="card skel-card skel-card--fill" style={{ minHeight: 340 }}>
            <Skeleton height={10} width={120} />
            <div className="hero__value-skel">
              <Skeleton height={56} width={150} />
              <Skeleton height={14} width={52} />
            </div>
            <Skeleton height={12} width="48%" />
            <span style={{ flex: 1 }} />
            <Skeleton height={40} radius={10} />
            <div className="hero__chips-skel">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} height={54} radius={12} />
              ))}
            </div>
          </div>
        </div>
        <div className="bento__metric">
          <MetricSkel />
        </div>
        <div className="bento__metric">
          <MetricSkel />
        </div>
        <div className="bento__wide">
          <SkelCard>
            <SkeletonChart height={300} legend compare />
          </SkelCard>
        </div>
        <div className="bento__side">
          <SkelCard className="skel-card--fill">
            <Skeleton height={14} />
            <SkeletonBars heights={[0.08, 0.06, 0.05, 0.05, 0.1, 0.28, 0.55, 0.72, 0.6, 0.5, 0.56, 0.52, 0.55, 0.68, 0.85, 0.95, 0.8, 0.6, 0.42, 0.25]} gap={3} minHeight={160} />
            <Skeleton height={10} width="40%" />
          </SkelCard>
        </div>
      </div>
    </SkeletonBlock>
  );
}

/* Where the placeholder visits sit on each row (percent of the day): a mix of
   short and long visits, some still open at the right, so it reads as a day. */
const TL_BARS: [number, number][][] = [
  [[62, 30]], [[8, 14], [48, 10]], [[70, 22]], [[22, 26]], [[4, 9], [36, 12], [80, 12]],
  [[55, 18]], [[14, 20], [66, 9]], [[40, 34]], [[28, 11], [74, 18]], [[86, 6]],
];
const TL_TICKS = [0, 20, 40, 60, 80, 100];

/** The visitor log's Timeline view in outline: the time axis, its hour lines, and
    rows of a person (avatar, name, visits) with their visits as bars. */
export function TimelineSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="vt vt--skel" aria-busy aria-label="Loading the timeline…" role="status">
      <div className="vt__head" aria-hidden>
        <span className="vt__name-col">Visitor</span>
        <div className="vt__track">
          {TL_TICKS.map((p, i) => (
            <span key={p} className="vt__tick" style={{ left: `${p}%` }} data-edge={i === 0 ? 'start' : i === TL_TICKS.length - 1 ? 'end' : undefined}>
              <Skeleton height={10} width={34} />
            </span>
          ))}
        </div>
      </div>
      <div className="vt__body" aria-hidden>
        <div className="vt__grid">
          {TL_TICKS.map((p) => (
            <i key={p} style={{ left: `${p}%` }} />
          ))}
        </div>
        <ul className="vt__rows">
          {Array.from({ length: rows }, (_, i) => (
            <li key={i} className="vt__row" style={{ ['--r' as string]: Math.min(i, 12) }}>
              <div className="vt__name-col vt__who">
                <Skeleton height={28} width={28} radius={99} />
                <span className="vt__skel-text">
                  <Skeleton height={12} width={`${58 + ((i * 17) % 30)}%`} />
                  <Skeleton height={10} width={`${36 + ((i * 11) % 18)}%`} />
                </span>
              </div>
              <div className="vt__track">
                {TL_BARS[i % TL_BARS.length].map(([left, width]) => (
                  <span key={left} className="vt__bar-skel" style={{ left: `${left}%`, width: `${width}%` }}>
                    <Skeleton height={22} radius={6} />
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const timelineInUrl = () => typeof location !== 'undefined' && new URLSearchParams(location.search).get('view') === 'timeline';

export function EntriesSkeleton() {
  const timeline = timelineInUrl();
  return (
    <SkeletonBlock label="Loading the visitor log…" className="skel-page">
      <div className="skel-entries__summary">
        {[0, 1, 2].map((i) => (
          <SkelCard key={i}>
            <Skeleton height={40} width="40%" />
            <Skeleton height={10} width="60%" />
          </SkelCard>
        ))}
      </div>
      {timeline ? (
        <SkelCard className="skel-card--timeline">
          <TimelineSkeleton rows={8} />
        </SkelCard>
      ) : (
      <SkelCard>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="skel-entries__row">
            <Skeleton height={28} width={28} radius={99} />
            <Skeleton height={12} width="22%" />
            <Skeleton height={20} width={56} radius={99} />
            <Skeleton height={12} width="14%" />
            <Skeleton height={12} width={44} />
            <Skeleton height={12} width={44} />
            <Skeleton height={20} width={64} radius={99} />
          </div>
        ))}
      </SkelCard>
      )}
    </SkeletonBlock>
  );
}
