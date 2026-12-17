import { useEffect, useMemo, useRef, useState } from 'react';
import { dashboardApi } from '../services/dashboard-api';
import { SkeletonChart } from '@/shared/ui/StateViews';
import { Card, CardState } from '@/shared/ui/Card';
import { TimeSeriesChart, type Series } from '@/shared/charts/TimeSeriesChart';
import { useElementSize } from '@/shared/charts/useElementWidth';
import { ActivityFeedCard } from '../components/ActivityFeedCard';
import { PopularTimesCard } from '../components/PopularTimesCard';
import { GenderMixCard } from '../components/GenderMixCard';
import { LiveHeroCard } from '../components/LiveHeroCard';
import { DwellSpread } from '../components/DwellSpread';
import { FootfallTrend } from '../components/FootfallTrend';
import { DurationValue, MetricCard } from '@/shared/ui/MetricCard';
import { ChartSplineIcon, HourglassIcon, UserPlusIcon } from '@/shared/icons/animated';
import { LatestDataHint, useSite } from '@/modules/sites';
import { RollingNumber } from '@/shared/ui/RollingNumber';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { flowFor, liveOccupancyFor, useRealtime } from '@/modules/realtime';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import type { OccupancyBucket } from '@/contracts';
import { bucketHour, durationParts, formatDuration, formatNumber, percentChange } from '@/shared/lib/format';
import { comparisonWindow, dayWindows } from '@/shared/lib/time';
import { useAsync } from '@/shared/hooks/useAsync';

const COLORS = { primary: '#3552f2', compare: '#a3abba' };

/** Re-fetch today's analytics at most this often when live events arrive. */
const LIVE_REFRESH_MS = 30_000;

type Compare = 'yesterday' | 'lastweek';

/** In / out on the Live Occupancy card counts over this window. */
const FLOW_WINDOW_MIN = 5;
/* A change is only shown as a % when the base is at least this share of
   today's figure. Below it the base is usually a gap in the data (yesterday's
   feed started late), and "↑ 500%" would be true but misleading. */
const MIN_BASE_SHARE = 0.2;
const comparable = (curr: number, prev: number) => prev > 0 && prev >= curr * MIN_BASE_SHARE;

/** The API rounds windows to whole hours; keep only buckets inside the window. */
const inWindow = <B extends { utc: number }>(buckets: B[] | undefined, w: { fromUtc: number; toUtc: number }) =>
  (buckets ?? []).filter((b) => b.utc >= w.fromUtc - 3_599_999 && b.utc < w.toUtc);

export function DashboardPage() {
  const { site, date } = useSite();
  const { alerts, occupancy: liveMap, flow: flowLog, connectedAt } = useRealtime();
  const now = useNow(5000); // slides the in/out window along
  const siteId = site!.siteId;
  const tz = site!.timezone;

  const [refreshKey] = useState(0); // bump to force a full (loading) refresh
  const [liveTick, setLiveTick] = useState(0); // live: silent background refresh
  const [compare, setCompare] = useState<Compare>('yesterday');
  const [occFillRef, occFill] = useElementSize<HTMLDivElement>();

  // Computed once per (site, date, refresh) so "now" is stable per load.
  const win = useMemo(() => dayWindows(date, tz), [date, tz, refreshKey, liveTick]); // eslint-disable-line react-hooks/exhaustive-deps
  const { previous: prevWin, current: currWin } = win;
  const compareWin = useMemo(
    () => (compare === 'yesterday' ? prevWin : comparisonWindow(date, tz, currWin, 7)),
    [compare, prevWin, currWin, date, tz],
  );
  const deps = [siteId, date, tz, refreshKey];
  const curr = { siteId, ...win.current };
  const prev = { siteId, ...win.previous };

  // remembered per site and day: coming back shows the last figures at once, then refreshes them
  const ck = (name: string) => `dashboard.${name}|${siteId}|${date}`;
  const footfall = useAsync((s) => dashboardApi.footfall(curr, s), deps, win, ck('footfall'));
  const footfallPrev = useAsync((s) => dashboardApi.footfall(prev, s), deps, win, ck('footfallPrev'));
  const dwell = useAsync((s) => dashboardApi.dwell(curr, s), deps, win, ck('dwell'));
  const dwellPrev = useAsync((s) => dashboardApi.dwell(prev, s), deps, win, ck('dwellPrev'));
  const occupancy = useAsync((s) => dashboardApi.occupancy(curr, s), deps, win, ck('occupancy'));
  const occupancyCmp = useAsync((s) => dashboardApi.occupancy({ siteId, ...compareWin }, s), [...deps, compare], compareWin, ck(`occupancy.${compare}`));
  const demographics = useAsync((s) => dashboardApi.demographics(curr, s), deps, win, ck('demographics'));
  /* The day's visits (one call, ~0.3 s for a day). Two uses:
     - today: who is inside now, per zone (open visits), filling the zone split
       until every zone has reported over the live feed;
     - any day: entries per hour, for the footfall card's peak hour and rate. */
  // only the three fields used here are kept: a busy day is thousands of visits,
  // and this small form also fits in the browser's storage, so a refresh starts from it
  const insideNow = useAsync(
    (s) =>
      dashboardApi
        .entries({ ...curr, pageSize: 10_000, pageNumber: 1 }, s)
        .then((page) => ({ records: page.records.map(({ zoneId, entryUtc, exitUtc }) => ({ zoneId, entryUtc, exitUtc })) })),
    deps,
    win,
    ck('visits'),
  );
  const entryStats = useMemo(() => {
    const recs = insideNow.data?.records;
    if (!recs?.length) return null;
    const perHour = new Map<string, number>();
    for (const r of recs) {
      if (r.entryUtc < curr.fromUtc || r.entryUtc >= curr.toUtc) continue;
      const h = `${formatClockIn(r.entryUtc, tz).slice(0, 2)}:00`;
      perHour.set(h, (perHour.get(h) ?? 0) + 1);
    }
    if (!perHour.size) return null;
    const [peakHour, peakCount] = [...perHour.entries()].reduce((a, b) => (b[1] > a[1] ? b : a));
    const total = [...perHour.values()].reduce((a, b) => a + b, 0);
    // per hour that had any entries: a quiet night doesn't drag the rate down
    return { peakHour, peakCount, perHour: Math.round(total / perHour.size) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insideNow.data, tz]);

  // Event-driven refresh (no fixed polling): while viewing today, new alerts for
  // this site trigger a silent re-fetch, at most every LIVE_REFRESH_MS.
  // Keyed on the newest alert for this site, not the list length: the list is
  // capped, so once full its length would stop changing and refreshes would stop.
  const latestSiteAlert = alerts.find((a) => !a.siteId || a.siteId === siteId)?.id;
  const lastLiveRefresh = useRef(0);
  useEffect(() => {
    if (!win.isToday || !latestSiteAlert) return;
    if (!lastLiveRefresh.current) lastLiveRefresh.current = Date.now();
    const wait = Math.max(0, lastLiveRefresh.current + LIVE_REFRESH_MS - Date.now());
    const id = window.setTimeout(() => {
      lastLiveRefresh.current = Date.now();
      setLiveTick((t) => t + 1);
    }, wait);
    return () => window.clearTimeout(id);
  }, [latestSiteAlert, win.isToday]);

  // ---- Derived values -------------------------------------------------------
  const occBuckets: OccupancyBucket[] = inWindow(occupancy.data?.buckets, win.current);
  const cmpBuckets: OccupancyBucket[] = inWindow(occupancyCmp.data?.buckets, compareWin);
  const demoBuckets = inWindow(demographics.data?.buckets, win.current);

  const liveFeed = win.isToday ? liveOccupancyFor(liveMap, siteId) : null;
  const live = useMemo(() => {
    if (!liveFeed || !site || !insideNow.data) return liveFeed;
    const seed = new Map<string, number>();
    for (const r of insideNow.data.records) if (r.exitUtc == null) seed.set(r.zoneId, (seed.get(r.zoneId) ?? 0) + 1);
    const fromFeed = new Map(liveFeed.zones.map((z) => [z.zoneId, z.count]));
    return {
      ...liveFeed,
      zones: site.zones.map((z) => ({ zoneId: z.zoneId, zoneName: z.name, count: fromFeed.get(z.zoneId) ?? seed.get(z.zoneId) ?? 0 })),
    };
  }, [liveFeed, site, insideNow.data]);
  const flowNow = win.isToday ? flowFor(flowLog, connectedAt, siteId, FLOW_WINDOW_MIN * 60_000, now) : null;
  const lastBucket = occBuckets.at(-1);
  const peakBucket = occBuckets.reduce<OccupancyBucket | undefined>((p, b) => (!p || b.avg > p.avg ? b : p), undefined);
  const heroFallback = win.isToday
    ? lastBucket && { value: lastBucket.avg, caption: `Average for the ${bucketHour(lastBucket.local)} hour · live feed connecting` }
    : peakBucket && { value: peakBucket.avg, caption: `Busiest hour was ${bucketHour(peakBucket.local)}` };

  const ff = footfall.data;
  const ffPrev = footfallPrev.data;
  const dw = dwell.data;
  const dwPrev = dwellPrev.data;

  const cmpByHour = new Map(cmpBuckets.map((b) => [bucketHour(b.local), Math.round(b.avg)]));
  const occupancySeries = occBuckets.map((b) => ({
    label: bucketHour(b.local),
    current: Math.round(b.avg),
    compare: cmpByHour.get(bucketHour(b.local)) ?? null,
  }));

  const occupancyDefs: Series[] = [
    { key: 'compare', name: compare === 'yesterday' ? 'Yesterday' : 'Same day last week', color: COLORS.compare, dashed: true },
    { key: 'current', name: win.isToday ? 'Today' : 'Selected day', color: COLORS.primary, area: true },
  ];


  return (
    <div className="dashboard">
      {ff?.footfall === 0 && <LatestDataHint key={`${siteId}|${date}`} />}

      <div className="bento">
        <div className="bento__hero">
          <LiveHeroCard
            site={site!}
            isToday={win.isToday}
            live={live}
            fallback={heroFallback ?? null}
            loading={occupancy.loading}
            flow={flowNow && { ...flowNow, windowMin: FLOW_WINDOW_MIN }}
          />
        </div>

        <div className="bento__metric">
          <MetricCard
            expandable
            title="Footfall"
            subtitle={win.isToday ? 'Entries since midnight' : 'Total entries that day'}
            icon={UserPlusIcon}
            info={{
              label: 'What does Footfall show?',
              content: (
                <>
                  The <strong>number of entries</strong> recorded {win.isToday ? 'since midnight' : 'that day'}, venue time. Every time
                  someone comes in counts, so a person who visits three times counts three times. The pill compares it with{' '}
                  <strong>{win.isToday ? 'yesterday at this same time' : 'the day before'}</strong>; when that figure is too small to
                  compare fairly (usually a gap in the data), only the figure is shown. The line is the <strong>last 7 days</strong>{' '}
                  against their average (dashed), with today's partial count dashed in. Below it: the busiest hour and the average entries
                  per hour. Point at a day to read it.
                </>
              ),
            }}
            value={<RollingNumber value={ff?.footfall ?? 0} />}
            change={ff && ffPrev && comparable(ff.footfall, ffPrev.footfall) ? percentChange(ff.footfall, ffPrev.footfall) : null}
            compare={
              !ffPrev
                ? null
                : ffPrev.footfall
                  ? // too small a base for a fair %: just the figure, no "vs"
                    `${ff && comparable(ff.footfall, ffPrev.footfall) ? 'vs ' : ''}${formatNumber(ffPrev.footfall)} ${win.isToday ? 'at this time yesterday' : 'the day before'}`
                  : // "vs 0" would read as a real empty day; usually it means no data was recorded
                    `No visits recorded ${win.isToday ? 'yesterday' : 'the day before'} to compare`
            }
            loading={footfall.loading}
            error={footfall.error}
            onRetry={() => {
              footfall.reload();
              footfallPrev.reload();
            }}
          >
            <FootfallTrend siteId={siteId} tz={tz} date={date} isToday={win.isToday} current={win.current} refreshToken={win} stats={entryStats} hold={footfall.loading} />
          </MetricCard>
        </div>

        <div className="bento__metric">
          <MetricCard
            expandable
            title="Dwell time"
            subtitle="Average time per visit"
            icon={HourglassIcon}
            info={{
              label: 'What does Dwell time show?',
              content: (
                <>
                  The <strong>average time a visit lasts</strong>, from entry to exit, over visits that have ended. The grey pill compares
                  it with {win.isToday ? 'yesterday at this time' : 'the day before'} (grey because longer or shorter isn't good or bad
                  in itself). An average can be dragged up by a few long stays, so the curve shows the <strong>spread</strong>: how many
                  visits last how long. The shaded part is the <strong>middle half</strong> of visits, the dashed line the{' '}
                  <strong>median</strong> and the diamond the average. Point at the curve to see what share of visits end by then.
                </>
              ),
            }}
            value={<DurationValue parts={durationParts(dw?.dwellRecords ? dw.avgDwellMinutes : null)} />}
            // an average from a handful of visits isn't a fair base: compare only when yesterday had enough
            change={dw?.dwellRecords && dwPrev && comparable(dw.dwellRecords, dwPrev.dwellRecords) ? percentChange(dw.avgDwellMinutes, dwPrev.avgDwellMinutes) : null}
            neutral
            compare={
              dwPrev?.dwellRecords
                ? `${dw && comparable(dw.dwellRecords, dwPrev.dwellRecords) ? 'vs ' : ''}${formatDuration(dwPrev.avgDwellMinutes)} ${win.isToday ? 'at this time yesterday' : 'the day before'}`
                : dw
                  ? `${formatNumber(dw.dwellRecords)} completed visits`
                  : null
            }
            loading={dwell.loading}
            error={dwell.error}
            onRetry={() => {
              dwell.reload();
              dwellPrev.reload();
            }}
          >
            <DwellSpread
              siteId={siteId}
              current={win.current}
              isLive={win.isToday}
              refreshToken={win}
              avgMinutes={dw?.dwellRecords ? dw.avgDwellMinutes : null}
              hold={dwell.loading}
            />
          </MetricCard>
        </div>

        <div className="bento__wide">
          <Card
            expandable
            title="Occupancy over time"
            icon={ChartSplineIcon}
            info={{
              label: 'What does Occupancy over time show?',
              content: (
                <>
                  The <strong>average number of people inside</strong> in each hour of the day (solid line), against the same hours{' '}
                  <strong>yesterday</strong> or the <strong>same day last week</strong> (dashed), picked with the switch. The tag at the
                  end of the line is the latest hour. Where the solid line runs above the dashed one, it is busier than usual. Point at
                  the chart to read an hour.
                </>
              ),
            }}
            subtitle="Average people inside, per hour"
            onRefresh={() => {
              occupancy.reload();
              occupancyCmp.reload();
            }}
            refreshing={occupancy.loading}
            actions={
              <SegmentedControl
                size="sm"
                label="Compare with"
                value={compare}
                onChange={setCompare}
                options={[
                  { value: 'yesterday', label: 'Yesterday' },
                  { value: 'lastweek', label: 'Last week' },
                ]}
              />
            }
          >
            <CardState
              loading={occupancy.loading}
              error={occupancy.error}
              empty={occupancySeries.every((p) => !p.current && !p.compare)}
              onRetry={occupancy.reload}
              minHeight={300}
              skeleton={<SkeletonChart height={300} legend compare />}
            >
              <div ref={occFillRef} className="occ-fill">
                <TimeSeriesChart
                  data={occupancySeries}
                  series={occupancyDefs}
                  // the card's free height, less the legend row under the plot
                  height={Math.max(300, occFill.height - 30)}
                  ariaLabel="Average occupancy per hour"
                  endMarker={win.isToday ? 'current' : undefined}
                />
              </div>
            </CardState>
          </Card>
        </div>

        <div className="bento__side">
          <PopularTimesCard
            key={`${siteId}|${date}`}
            site={site!}
            date={date}
            isToday={win.isToday}
            buckets={occBuckets}
            loading={occupancy.loading}
            error={occupancy.error}
            onRetry={occupancy.reload}
            live={live?.count ?? null}
          />
        </div>

        <div className="bento__gender">
          <GenderMixCard
            buckets={demoBuckets}
            loading={demographics.loading}
            error={demographics.error}
            onRetry={demographics.reload}
          />
        </div>

        <div className="bento__feed">
          <ActivityFeedCard site={site!} />
        </div>
      </div>
    </div>
  );
}
