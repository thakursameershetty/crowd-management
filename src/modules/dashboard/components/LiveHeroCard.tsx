import { useEffect, useRef, useState } from 'react';
import type { SecurityLevel, Site, ZoneCount } from '@/contracts';
import { zoneShortName } from '@/shared/lib/format';
import { Skeleton, SkeletonBlock } from '@/shared/ui/StateViews';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '@/shared/icons/animated';
import { PlayOnMount } from '@/shared/icons/PlayOnMount';
import { InfoTip } from '@/shared/ui/InfoTip';
import { RollingNumber } from '@/shared/ui/RollingNumber';
import { formatClockIn } from '@/shared/hooks/useNow';
import { mouseOnly } from '@/shared/lib/pointer';
import { ExpandButton, FocusDialog } from '@/shared/ui/FocusDialog';
import { useFocusMorph } from '@/shared/ui/useFocusMorph';
import { useMovableContent } from '@/shared/ui/useMovableContent';
import { CardExpandedContext } from '@/shared/ui/card-expanded';
import { createPortal } from 'react-dom';

const LEVEL_ORDER: SecurityLevel[] = ['high', 'medium', 'low'];
/* Named for what they are — the venue's security zones — so the colours are
   never read as "how busy" (High 218 could otherwise look like a crowd level). */
const LEVEL_LABEL: Record<SecurityLevel, string> = { high: 'High security', medium: 'Medium security', low: 'Low security' };

interface LiveHeroCardProps {
  site: Site;
  isToday: boolean;
  /** Live socket value (today only). */
  live: { count: number; updatedAt: number; zones: ZoneCount[] } | null;
  /** Fallback when there is no live value: latest / peak hourly average. */
  fallback: { value: number; caption: string } | null;
  loading: boolean;
  /** People in / out over the recent window, from the live feed (today only). */
  flow: { in: number; out: number; since: number; partial: boolean; windowMin: number } | null;
}

/**
 * The page's focal card, in two columns. Left: how many people are inside,
 * and who came and went in the last few minutes. Right: the same people split
 * across the venue's security zones, one row each with a thin bar for its
 * share. Point at (or focus) a zone and the big number rolls to that zone's
 * count while the other rows step back. Live updates ease the bar widths.
 */
export function LiveHeroCard({ site, isToday, live, fallback, loading, flow }: LiveHeroCardProps) {
  const [hot, setHot] = useState<SecurityLevel | null>(null);

  // One entry per zone, high → medium → low, using the site's zone metadata.
  const zones = (live?.zones ?? [])
    .map((z) => {
      const meta = site.zones.find((m) => m.zoneId === z.zoneId || m.name === z.zoneName);
      return {
        level: (meta?.securityLevel ?? 'low') as SecurityLevel,
        name: zoneShortName(meta?.name ?? z.zoneName ?? 'Zone', site.name),
        count: z.count,
      };
    })
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
  const zoneTotal = zones.reduce((s, z) => s + z.count, 0);
  // the live feed reports one zone at a time: draw the split only once every
  // zone has reported, so it never shows a part-filled bar with wrong shares
  const zonesComplete = site.zones.length > 0 && zones.length >= site.zones.length;
  const hotZone = hot ? zones.find((z) => z.level === hot) : undefined;
  // expanded: the card opens on its own (height kept for its place in the grid)
  const { open: expanded, expand, collapse, cardStyle } = useFocusMorph<number>();
  // the body is built once and moved into the dialog and back, never rebuilt
  const { host, place } = useMovableContent();
  const sectionRef = useRef<HTMLElement>(null);
  // when the view closes, focus goes back to the expand button
  const refocus = useRef(false);
  useEffect(() => {
    if (expanded != null || !refocus.current) return;
    refocus.current = false;
    sectionRef.current?.querySelector<HTMLElement>('.card__expand')?.focus();
  }, [expanded]);
  const share = (n: number) => (zoneTotal ? Math.round((n / zoneTotal) * 100) : 0);

  const total = live?.count ?? fallback?.value ?? null;
  const shown = hotZone ? hotZone.count : total;

  // what the card shows: behind the "?" and in the expanded view
  const about = isToday ? (
              <>
                The <strong>number of people inside the venue right now</strong>, updated live from the venue's sensors. The pills count
                who came <strong>in</strong>, went <strong>out</strong>, and the difference (<strong>net</strong>) over the last few
                minutes. On the right, the same people split by <strong>security zone</strong>. Until the live feed connects, the figure is
                the average for the latest hour.
              </>
            ) : (
              <>
                For a past day there is no live count, so this is the day's <strong>busiest hour</strong>: the highest hourly average
                of people inside, and when it was.
              </>
            );

  const cols = (
    <>
        <div className="hero__cols">
        <div className="hero__main">
        <div className="hero__body" aria-live="polite">
          {shown == null && loading ? (
            <span className="hero__value-skel">
              <Skeleton height={56} width={150} />
              <Skeleton height={14} width={52} />
            </span>
          ) : (
            <p className="hero__value">
              {shown == null ? '—' : <RollingNumber value={shown} />}{' '}
              <span className="hero__unit">{hotZone ? `in ${hotZone.name}` : 'people'}</span>
            </p>
          )}
          <p className="hero__caption">
            {shown == null && loading ? (
              <Skeleton height={12} width="52%" />
            ) : hotZone
              ? `${share(hotZone.count)}% of everyone inside right now`
              : live
                ? `Inside right now · updated ${formatClockIn(live.updatedAt, site.timezone, true)} venue time`
                : (fallback?.caption ?? (isToday ? 'Waiting for the live feed…' : ' '))}
          </p>
        </div>

        {/* In / out right now — counted from the live entry/exit stream */}
        {isToday && !flow && (
          <div className="hero__flow" aria-hidden>
            <Skeleton height={30} width={64} radius={999} />
            <Skeleton height={30} width={72} radius={999} />
            <Skeleton height={30} width={66} radius={999} />
          </div>
        )}
        {flow && (
          <div className="hero__flow" aria-label={`In the ${flow.partial ? 'time since connecting' : `last ${flow.windowMin} minutes`}: ${flow.in} ${flow.in === 1 ? 'person' : 'people'} came in and ${flow.out} left.`}>
            <span className="flow flow--in">
              <span className="flow__icon">
                <PlayOnMount key={`in-${flow.in}`} icon={ArrowDownLeftIcon} size={14} />
              </span>
              In
              <strong>
                <RollingNumber value={flow.in} />
              </strong>
            </span>
            <span className="flow flow--out">
              <span className="flow__icon">
                <PlayOnMount key={`out-${flow.out}`} icon={ArrowUpRightIcon} size={14} />
              </span>
              Out
              <strong>
                <RollingNumber value={flow.out} />
              </strong>
            </span>
            <span className="flow flow--net">
              Net
              <strong>
                {flow.in - flow.out > 0 ? '+' : flow.in - flow.out < 0 ? '−' : ''}
                <RollingNumber value={Math.abs(flow.in - flow.out)} />
              </strong>
            </span>
            <span className="hero__flow-window">
              {flow.partial ? `since ${formatClockIn(flow.since, site.timezone)}` : `last ${flow.windowMin} min`}
            </span>
          </div>
        )}

        </div>

        <div className="hero__zones">
          <div className="hero__meter-head">
            <span>By security zone</span>
            <InfoTip label="What are security zones?" placement="top">
              Each venue is divided into <strong>high</strong>, <strong>medium</strong> and <strong>low security</strong> zones (from
              the site's zone list). Each row is how many of the people inside right now are in that zone, and its share. Colours show a
              zone's <strong>security level, not how busy it is</strong>.
            </InfoTip>
          </div>
          {zonesComplete && zoneTotal > 0 ? (
            <div className="hero-zones" onPointerLeave={mouseOnly(() => setHot(null))}>
              {zones.map((z) => (
                <button
                  key={z.level}
                  type="button"
                  className="hero-zone"
                  data-kind={z.level}
                  data-on={hot === z.level || undefined}
                  data-dim={(hot !== null && hot !== z.level) || undefined}
                  aria-pressed={hot === z.level}
                  aria-label={`${LEVEL_LABEL[z.level]} zone: ${z.count} people, ${share(z.count)}%`}
                  onPointerEnter={() => setHot(z.level)}
                  onFocus={() => setHot(z.level)}
                  onBlur={() => setHot(null)}
                >
                  <i className="hero-zone__dot" aria-hidden />
                  <span className="hero-zone__name">{LEVEL_LABEL[z.level]}</span>
                  <strong className="hero-zone__count">
                    <RollingNumber value={z.count} />
                  </strong>
                  <span className="hero-zone__share">{share(z.count)}%</span>
                  <span className="hero-zone__track" aria-hidden>
                    <i style={{ width: `${share(z.count)}%` }} />
                  </span>
                </button>
              ))}
            </div>
          ) : isToday ? (
            // today's zone counts are on their way (feed + open visits): hold their place
            <SkeletonBlock label="Loading zone breakdown…" className="hero-zones">
              {[0, 1, 2].map((i) => (
                <div key={i} className="hero-zone__skel">
                  <Skeleton height={12} width="70%" />
                  <Skeleton height={6} radius={99} />
                </div>
              ))}
            </SkeletonBlock>
          ) : (
            <p className="hero__note">Select today to see live occupancy by zone.</p>
          )}
        </div>
        </div>
    </>
  );

  const title = isToday ? 'Live occupancy' : 'Peak occupancy';
  const status = (
    <span className={`hero__status ${live ? 'is-live' : ''}`}>
      <span className="hero__dot" aria-hidden />
      {live ? 'Live' : isToday ? 'Connecting' : 'Historical'}
    </span>
  );

  const open = expanded != null && (
    <>
        {/* holds the card's place while it is open on its own */}
        <section className="card hero card--away" aria-label={`${title} (open in full view)`} style={{ minHeight: expanded }}>
          <header className="hero__head">
            <span className="hero__label">{title}</span>
          </header>
          <p className="card__away-note">Open in full view</p>
        </section>
        <FocusDialog
          title={title}
          actions={status}
          about={about}
          bodyClassName="hero hero--expanded"
          bodyRef={place}
          onClose={() => {
            refocus.current = true;
            collapse();
          }}
        />
    </>
  );

  const card = (
    <section ref={sectionRef} className="card hero" style={cardStyle} aria-label="Live occupancy" onPointerLeave={mouseOnly(() => setHot(null))}>
      <div className="hero__glow" aria-hidden />
      <header className="hero__head">
        <span className="hero__label">
          {isToday ? 'Live occupancy' : 'Peak occupancy'}
          <InfoTip label={isToday ? 'What does Live occupancy show?' : 'What does Peak occupancy show?'}>
            {about}
          </InfoTip>
        </span>
        <span className="hero__head-end">
          {status}
          <ExpandButton title={title} onClick={() => expand(sectionRef.current?.offsetHeight ?? 0, sectionRef.current)} />
        </span>
      </header>

      <div ref={place} className="card__slot" />
    </section>
  );

  // the body keeps one place in the tree whichever is showing, so it is never rebuilt
  return (
    <>
      {open || card}
      {createPortal(<CardExpandedContext.Provider value={expanded != null}>{cols}</CardExpandedContext.Provider>, host)}
    </>
  );
}
