import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { entriesApi } from '../services/entries-api';
import { Card } from '@/shared/ui/Card';
import { DurationValue, MetricCard } from '@/shared/ui/MetricCard';
import { ArrowDownLeftIcon, ArrowUpRightIcon, BookTextIcon, HourglassIcon, UserPlusIcon, UsersIcon } from '@/shared/icons/animated';
import { LatestDataHint, useSite } from '@/modules/sites';
import { Pagination } from '@/shared/ui/Pagination';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/StateViews';
import { RollingNumber } from '@/shared/ui/RollingNumber';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { groupByPerson, VisitTimeline } from '../components/VisitTimeline';
import { VisitDetails } from '../components/VisitDetails';
import { activeCount, ActiveFilters, ExportMenu, FilterButton, FilterTray, formatSpan, LogSearch, spanToDraft, type ExportFormat, matchesFilters, type Gender, type LogFilters, type Status, type Zone } from '../components/LogToolbar';
import { highlight, matchesAll, searchTerms } from '@/shared/lib/search';
import { downloadBlob, downloadCsv, localStamp, slug, toCsv } from '@/shared/lib/csv';
import { toXlsx } from '@/shared/lib/xlsx';
import type { EntryRecord } from '@/contracts';
import { FULL_DAY, formatRange, isFullDay, type TimeRange } from '@/shared/ui/TimeRangePicker';
import type { Span } from '@/shared/ui/RangeCalendar';
import { useStuck } from '@/shared/hooks/useStuck';
import { flowFor, liveOccupancyFor, useRealtime } from '@/modules/realtime';
import { bucketHour, capitalize, durationParts, formatDuration, formatNumber, percentChange, zoneShortName } from '@/shared/lib/format';
import { addDays, todayIn, zonedMidnight } from '@/shared/lib/time';
import { useAsync } from '@/shared/hooks/useAsync';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import { ChartGantt, List } from 'lucide-react';

const COLUMNS = ['Visitor', 'Gender', 'Zone', 'Entered', 'Left', 'Duration', 'Status'];
/** Duration bars are scaled against this many minutes (longer visits show a full bar). */
const DWELL_BAR_MAX_MIN = 180;
/** In / out on the "Inside now" card counts over this window. */
const FLOW_WINDOW_MIN = 5;
/** Page 1 of today re-fetches silently on new entries, at most this often. */
const LIVE_REFRESH_MS = 15_000;

/* Times come from the UTC fields, shown in the venue's timezone: the API's
   entryLocal/exitLocal strings are actually UTC (e.g. "09:15" for 13:15 in Dubai). */
const timeOnly = (utc: number | null, tz: string, withDay = false) =>
  utc == null ? '—' : withDay ? `${new Date(utc).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz })}, ${formatClockIn(utc, tz)}` : formatClockIn(utc, tz);
const initial = (name: string) => name.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, '')[0] ?? '?';

type View = 'list' | 'timeline';

export function EntriesPage() {
  const { site, date, today } = useSite();
  const { alerts, occupancy: liveMap, flow: flowLog, connectedAt } = useRealtime();
  const siteId = site!.siteId;
  const tz = site!.timezone;
  const now = useNow(5000);
  const minute = Math.floor(now / 60_000);
  const isToday = date === todayIn(tz, now);

  const [range, setRange] = useState<TimeRange>(FULL_DAY);
  // a custom period from the filter tray (may cross days); picking a day or site in the top bar drops it
  const [span, setSpan] = useState<Span | null>(null);
  const placeKey = `${siteId}|${date}`;
  const [spanFor, setSpanFor] = useState(placeKey);
  if (spanFor !== placeKey) {
    setSpanFor(placeKey);
    if (span) setSpan(null);
  }
  const [pageSize, setPageSize] = useState(25);
  const [liveTick, setLiveTick] = useState(0);
  const [stickyMarker, headerStuck] = useStuck();
  // List or Timeline, kept in the URL so a reload or a shared link keeps it
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'timeline' ? 'timeline' : 'list';
  /* Always edit the URL as it is now: the router's functional update hands back
     the params of the render it came from, so a delayed update (the search
     debounce) could otherwise undo a change made in between. */
  const updateParams = (edit: (p: URLSearchParams) => void) =>
    setParams(
      () => {
        const p = new URLSearchParams(window.location.search);
        edit(p);
        return p;
      },
      { replace: true },
    );
  const setParam = (key: string, value: string) =>
    updateParams((p) => {
      if (value) p.set(key, value);
      else p.delete(key);
    });
  const setView = (v: View) => setParam('view', v === 'list' ? '' : v);

  /* ── search + filters, in the URL like the view ── */
  const query = params.get('q') ?? '';
  // zone, status and gender: comma lists in the URL (zone=high,medium); the time range is page state
  const listParam = <T extends string>(key: string, allowed: readonly T[]) =>
    [...new Set((params.get(key) ?? '').split(',').filter((v): v is T => (allowed as readonly string[]).includes(v)))];
  const zones = listParam<Zone>('zone', ['high', 'medium', 'low']);
  const statuses = listParam<Status>('status', ['inside', 'left']);
  const genders = listParam<Gender>('gender', ['male', 'female']);
  const filters: LogFilters = { range, span, zones, statuses, genders };
  const applyFilters = (f: LogFilters) => {
    setRange(f.range);
    setSpan(f.span);
    updateParams((p) => {
      for (const [key, list] of [['zone', f.zones], ['status', f.statuses], ['gender', f.genders]] as const) {
        if (list.length) p.set(key, list.join(','));
        else p.delete(key);
      }
    });
  };
  const [trayOpen, setTrayOpen] = useState(false);
  const [filterBtn, setFilterBtn] = useState<HTMLButtonElement | null>(null);
  // what the user types shows at once; the search runs once they pause
  const [typed, setTyped] = useState(query);
  useEffect(() => {
    if (typed === query) return;
    const id = window.setTimeout(() => setParam('q', typed.trim() ? typed : ''), 200);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  const terms = useMemo(() => searchTerms(query), [query]);
  const filtering = terms.length > 0 || zones.length + statuses.length + genders.length > 0;
  const searchRef = useRef<HTMLInputElement>(null);
  // "/" jumps to the search box from anywhere on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || t.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Query window: the selected time range within the selected local day.
  const win = useMemo(() => {
    if (span) return span;
    const dayStart = zonedMidnight(date, tz);
    // Future parts of "today" simply have no records yet.
    return { fromUtc: dayStart + range.from * 60_000, toUtc: dayStart + range.to * 60_000 };
  }, [date, tz, range, span]);

  // The window cut at "now" (for averages), and the same window yesterday cut
  // at the same time of day — so every comparison is like for like.
  const { nowWin, prevWin } = useMemo(() => {
    const t = minute * 60_000;
    if (span) {
      // a custom period is compared with the same length of time just before it
      const end = Math.min(span.toUtc, Math.max(span.fromUtc, t));
      const len = span.toUtc - span.fromUtc;
      return { nowWin: { fromUtc: span.fromUtc, toUtc: end }, prevWin: { fromUtc: span.fromUtc - len, toUtc: end - len } };
    }
    const dayStart = zonedMidnight(date, tz);
    const prevStart = zonedMidnight(addDays(date, -1), tz);
    const end = Math.min(win.toUtc, Math.max(win.fromUtc, t));
    return {
      nowWin: { fromUtc: win.fromUtc, toUtc: end },
      prevWin: { fromUtc: prevStart + range.from * 60_000, toUtc: prevStart + (end - dayStart) },
    };
  }, [date, tz, range, span, win, minute]);

  // Page belongs to the current filter: changing site/date/range/size resets it to 1.
  const filterKey = `${siteId}|${date}|${range.from}-${range.to}|${span?.fromUtc}-${span?.toUtc}|${pageSize}|${query}|${zones}|${statuses}|${genders}`;
  const [pageState, setPageState] = useState({ key: filterKey, page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (p: number) => {
    setPageState({ key: filterKey, page: p });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ── data ── */
  const empty = win.toUtc <= win.fromUtc;
  const entries = useAsync(
    (signal) =>
      !empty
        ? entriesApi.entries({ siteId, ...win, pageSize, pageNumber: page }, signal)
        : Promise.resolve({ siteId, ...win, pageSize, pageNumber: 1, totalRecords: 0, totalPages: 1, records: [] }),
    [siteId, win, page, pageSize],
    liveTick,
    `log.page|${siteId}|${win.fromUtc}|${win.toUtc}|${page}|${pageSize}`,
  );
  /* The API has no search or filters: while searching or filtering, fetch the
     whole window once (a day is ~1k visits, ~0.3 s) and filter it here. */
  const SEARCH_CAP = 10_000;
  // the timeline groups visits by person, so it needs the whole window too
  // (and the filter tray, for its counts)
  const needAll = filtering || view === 'timeline' || trayOpen;
  const all = useAsync(
    needAll && !empty ? (signal) => entriesApi.entries({ siteId, ...win, pageSize: SEARCH_CAP, pageNumber: 1 }, signal) : null,
    [siteId, win, needAll],
    liveTick,
    `log.all|${siteId}|${win.fromUtc}|${win.toUtc}`,
  );
  const zoneKey = zones.join(), statusKey = statuses.join(), genderKey = genders.join();
  const keep = useCallback(
    (r: EntryRecord) => matchesFilters(r, { range, span: null, zones, statuses, genders }) && matchesAll(r.personName, terms),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [zoneKey, statusKey, genderKey, terms],
  );
  // the tray counts within the search, before its own filters
  const searched = useMemo(() => (all.data ? all.data.records.filter((r) => matchesAll(r.personName, terms)) : null), [all.data, terms]);
  const matched = useMemo(() => (all.data?.records ?? []).filter(keep), [all.data, keep]);
  const summaryKey = [siteId, win.fromUtc, win.toUtc];
  const sk = (name: string) => `log.${name}|${siteId}|${win.fromUtc}|${win.toUtc}`;
  const visitsPrev = useAsync((s) => entriesApi.footfall({ siteId, ...prevWin }, s), summaryKey, prevWin, sk('visitsPrev'));
  const dwell = useAsync((s) => entriesApi.dwell({ siteId, ...nowWin }, s), summaryKey, liveTick, sk('dwell'));
  const dwellPrev = useAsync((s) => entriesApi.dwell({ siteId, ...prevWin }, s), summaryKey, prevWin, sk('dwellPrev'));
  const occupancy = useAsync((s) => entriesApi.occupancy({ siteId, ...nowWin }, s), summaryKey, liveTick, sk('occupancy'));

  /* ── live: quietly refresh page 1 of today as people come and go ── */
  const latestSiteAlert = alerts.find((a) => !a.siteId || a.siteId === siteId)?.id;
  const lastLive = useRef(0);
  const windowIsLive = span ? span.fromUtc <= now && span.toUtc > now : isToday && win.toUtc > now;
  useEffect(() => {
    if (!windowIsLive || page !== 1 || !latestSiteAlert) return;
    if (!lastLive.current) lastLive.current = Date.now();
    const id = window.setTimeout(
      () => {
        lastLive.current = Date.now();
        setLiveTick((t) => t + 1);
      },
      Math.max(0, lastLive.current + LIVE_REFRESH_MS - Date.now()),
    );
    return () => window.clearTimeout(id);
  }, [latestSiteAlert, windowIsLive, page]);

  /* ── summary values ── */
  const total = entries.data?.totalRecords ?? 0;
  // live figures only while the window shown includes now
  const liveWindow = span ? windowIsLive : isToday;
  const live = liveWindow ? liveOccupancyFor(liveMap, siteId) : null;
  const flow = liveWindow ? flowFor(flowLog, connectedAt, siteId, FLOW_WINDOW_MIN * 60_000, now) : null;
  const lastBucket = occupancy.data?.buckets.filter((b) => b.utc < nowWin.toUtc).at(-1);
  // a period crossing midnight: times in the list carry their day
  const spansDays = !!span && spanToDraft(span, tz).startDate !== spanToDraft(span, tz).endDate;
  const rangeLabel = span ? formatSpan(span, tz) : isFullDay(range) ? 'Whole day' : formatRange(range);
  const sameWindow = span ? 'the same length of time before' : isToday ? 'the same window yesterday' : 'the same window the day before';

  const records = entries.data?.records ?? [];
  const totalPages = Math.max(entries.data?.totalPages ?? 1, 1);

  /* what the list / timeline shows: a page of the API, or a page of the matches */
  // timeline: one row per person, paged by people
  const timeline = view === 'timeline';
  const people = useMemo(() => (timeline ? groupByPerson(matched) : []), [timeline, matched]);
  const pagePeople = people.slice((page - 1) * pageSize, page * pageSize);
  const fromAll = filtering || timeline;
  const listRecords = filtering ? matched.slice((page - 1) * pageSize, page * pageSize) : records;
  const listTotal = timeline ? people.length : filtering ? matched.length : total;
  const listPages = fromAll ? Math.max(1, Math.ceil(listTotal / pageSize)) : totalPages;
  const listReady = fromAll ? !!all.data : !!entries.data;
  const listLoading = fromAll ? all.loading && !all.data : entries.loading && !entries.data;
  const listStale = fromAll ? all.loading && !!all.data : entries.loading && !!entries.data;
  const listError = fromAll ? all.error : entries.error;
  const listReload = fromAll ? all.reload : entries.reload;
  const capped = fromAll && all.data && all.data.totalRecords > all.data.records.length;
  const renderName = (name: string) => highlight(name, terms);

  /* ── export: everything the log shows (range, search, filters), all pages ── */
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportFile = async (format: ExportFormat) => {
    setExporting(true);
    setExportError(null);
    try {
      let rows: EntryRecord[];
      if (filtering && all.data && all.data.records.length === all.data.totalRecords) {
        rows = matched; // already fetched for the search
      } else {
        // the whole window, a page at a time (one request for a normal day)
        const PAGE = 5000;
        rows = [];
        for (let n = 1; ; n++) {
          const res = await entriesApi.entries({ siteId, ...win, pageSize: PAGE, pageNumber: n });
          rows.push(...res.records);
          if (n >= res.totalPages || !res.records.length) break;
        }
        rows = rows.filter(keep);
      }
      const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}${String(m % 60).padStart(2, '0')}`;
      const name = [
        'visitor-log',
        slug(site!.name),
        ...(span
          ? ((d) => [`${d.startDate}-${d.startTime.replace(':', '')}`, 'to', `${d.endDate}-${d.endTime.replace(':', '')}`])(spanToDraft(span, tz))
          : [date, !isFullDay(range) && `${hhmm(range.from)}-${hhmm(range.to)}`]),
        terms.length && `q-${slug(query)}`,
        zones.length && `${zones.join('-')}-security`,
        statuses.join('-'),
        genders.join('-'),
      ]
        .filter(Boolean)
        .join('_');
      const header = ['Visitor', 'Gender', 'Zone', 'Security level', `Entered (${tz})`, `Left (${tz})`, 'Duration (min)', 'Status', 'Person ID'];
      const table = rows.map((r) => [
        r.personName,
        capitalize(r.gender),
        zoneShortName(r.zoneName, site!.name),
        capitalize(r.severity),
        localStamp(r.entryUtc, tz),
        localStamp(r.exitUtc, tz),
        r.dwellMinutes == null ? null : Math.round(r.dwellMinutes * 10) / 10,
        r.exitUtc == null ? 'Inside' : 'Left',
        r.personId,
      ]);
      if (format === 'xlsx') downloadBlob(`${name}.xlsx`, toXlsx(`Visitor log ${date}`, header, table));
      else downloadCsv(`${name}.csv`, toCsv(header, table));
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  /* list rows open the same visit details as the timeline's bars */
  const [openVisit, setOpenVisit] = useState<{ key: string; anchor: HTMLElement } | null>(null);
  const [listBox, setListBox] = useState<HTMLDivElement | null>(null);
  const closeVisit = useCallback(() => setOpenVisit(null), []);
  const visitKey = (r: { personId: string; entryUtc: number }) => `${r.personId}-${r.entryUtc}`;
  const openListRecord = openVisit ? listRecords.find((r) => visitKey(r) === openVisit.key) : undefined;
  const closeTray = useCallback(() => setTrayOpen(false), []);
  const clearFilters = () => {
    setTyped('');
    updateParams((p) => {
      p.delete('q');
      p.delete('zone');
      p.delete('status');
      p.delete('gender');
    });
  };

  return (
    <div className="entries">
      <div className="entries__summary">
        <MetricCard
          title="Visits"
          subtitle={rangeLabel}
          icon={UserPlusIcon}
          info={{
            label: 'What does Visits show?',
            content: (
              <>
                The <strong>number of visits</strong> that began in the time range picked above, at this site. Someone who came in twice
                counts twice. The pill compares it with the <strong>same window the day before</strong>.
              </>
            ),
          }}
          value={<RollingNumber value={total} />}
          change={entries.data && visitsPrev.data?.footfall ? percentChange(total, visitsPrev.data.footfall) : null}
          compare={
            !visitsPrev.data
              ? null
              : visitsPrev.data.footfall
                ? `vs ${formatNumber(visitsPrev.data.footfall)} in ${sameWindow}`
                : `No visits recorded in ${sameWindow} to compare`
          }
          loading={entries.loading && !entries.data}
          error={entries.error}
          onRetry={() => {
            entries.reload();
            visitsPrev.reload();
          }}
        />
        <MetricCard
          title="Avg visit length"
          subtitle="Visits that have ended"
          icon={HourglassIcon}
          info={{
            label: 'What does Avg visit length show?',
            content: (
              <>
                The <strong>average time from entry to exit</strong> for visits in this range that <strong>have ended</strong> (people
                still inside aren't counted until they leave). The pill compares it with the same window the day before.
              </>
            ),
          }}
          value={<DurationValue parts={durationParts(dwell.data?.dwellRecords ? dwell.data.avgDwellMinutes : null)} />}
          change={
            dwell.data?.dwellRecords && dwellPrev.data?.dwellRecords
              ? percentChange(dwell.data.avgDwellMinutes, dwellPrev.data.avgDwellMinutes)
              : null
          }
          compare={
            dwellPrev.data?.dwellRecords
              ? `vs ${formatDuration(dwellPrev.data.avgDwellMinutes)} in ${sameWindow}`
              : dwell.data
                ? `${formatNumber(dwell.data.dwellRecords)} finished visits`
                : null
          }
          loading={dwell.loading && !dwell.data}
          error={dwell.error}
          onRetry={() => {
            dwell.reload();
            dwellPrev.reload();
          }}
        />
        <MetricCard
          title={live ? 'Inside now' : 'Inside at the end'}
          subtitle={live ? 'Live from the venue feed' : lastBucket ? `Hourly average, ${bucketHour(lastBucket.local)}` : 'Hourly average'}
          icon={UsersIcon}
          info={{
            label: live ? 'What does Inside now show?' : 'What does Inside at the end show?',
            content: live ? (
              <>
                The <strong>number of people inside right now</strong>, straight from the venue's live feed, with how many came{' '}
                <strong>in</strong> and went <strong>out</strong> in the last few minutes.
              </>
            ) : (
              <>
                For a past range there is no live count, so this is the <strong>average number of people inside</strong> during the
                last hour of the range, from the hourly occupancy figures.
              </>
            ),
          }}
          value={<RollingNumber value={live?.count ?? lastBucket?.avg ?? 0} />}
          compare={
            live && flow ? (
              <span className="entries__flow">
                <span className="entries__flow-in">
                  <ArrowDownLeftIcon size={13} className="aicon" />
                  {flow.in} in
                </span>
                <span className="entries__flow-out">
                  <ArrowUpRightIcon size={13} className="aicon" />
                  {flow.out} out
                </span>
                <span>· {flow.partial ? 'since you opened this' : `last ${FLOW_WINDOW_MIN} min`}</span>
              </span>
            ) : lastBucket ? (
              'Avg people inside in the last hour shown'
            ) : null
          }
          loading={!live && occupancy.loading && !occupancy.data}
          error={live ? null : occupancy.error}
          onRetry={occupancy.reload}
        />
      </div>

      <Card
        title="Visitor log"
        icon={BookTextIcon}
        info={{
          label: 'What does the Visitor log show?',
          content: (
            <>
              <strong>Every visit</strong> in the chosen time range: who, which zone, when they came in and left, and for how long.{' '}
              <strong>List</strong> shows one row per visit, newest first; <strong>Timeline</strong> shows one row per person across the
              day, with a bar for each visit. Search by name, use <strong>Filters</strong> for the time of day, zone, status and gender, and export what you see as CSV. Click a visit
              for its details and the person's full history.
            </>
          ),
        }}
        subtitle={
          timeline && all.data
            ? `${formatNumber(people.length)} ${people.length === 1 ? 'person' : 'people'} · ${formatNumber(matched.length)} visits${filtering ? ' match' : ''} · ${rangeLabel}`
            : filtering
            ? all.data
              ? `${formatNumber(listTotal)} of ${formatNumber(all.data.totalRecords)} visits match · ${rangeLabel}`
              : 'Searching visits…'
            : entries.data
              ? `${formatNumber(total)} visits · ${rangeLabel}${windowIsLive && page === 1 ? ' · updating live' : ''}`
              : 'Loading visits…'
        }
        onRefresh={listReload}
        refreshing={fromAll ? all.loading : entries.loading}
        actions={
          <div className="entries__view-actions">
            <LogSearch ref={searchRef} query={typed} onQuery={setTyped} />
            <FilterButton ref={setFilterBtn} count={activeCount(filters)} open={trayOpen} onClick={() => setTrayOpen((o) => !o)} />
            <SegmentedControl
              label="View"
              size="sm"
              iconOnly
              value={view}
              onChange={setView}
              options={[
                { value: 'list', label: 'List view', icon: <List size={16} aria-hidden /> },
                { value: 'timeline', label: 'Timeline view', icon: <ChartGantt size={16} aria-hidden /> },
              ]}
            />
            <ExportMenu
              onExport={exportFile}
              busy={exporting}
              disabled={empty || (listReady && listTotal === 0)}
              // always visits, also in the timeline (which counts people)
              what={listReady ? ((n) => `${formatNumber(n)} ${n === 1 ? 'visit' : 'visits'}`)(timeline ? matched.length : listTotal) : undefined}
            />
          </div>
        }
        className="table-card"
        stickyHead
        bar={<ActiveFilters value={filters} onChange={applyFilters} tz={tz} />}
      >
        <FilterTray open={trayOpen} onClose={closeTray} value={filters} onApply={applyFilters} records={searched} returnFocus={filterBtn} tz={tz} today={today} date={date} place={site!.city} />
        {exportError && (
          <p className="log-note log-note--error" role="alert">
            Couldn't export: {exportError}
          </p>
        )}
        {capped && <p className="log-note">Searching the first {formatNumber(SEARCH_CAP)} visits of this window. Narrow the time range to search the rest.</p>}

        {view === 'timeline' ? (
          <VisitTimeline
            people={pagePeople}
            siteId={siteId}
            siteName={site!.name}
            tz={tz}
            openEnd={Math.min(now, win.toUtc)}
            showNow={windowIsLive}
            loading={listLoading}
            stale={listStale}
            renderName={renderName}
          />
        ) : (
        <div ref={setListBox} className="table-wrap" aria-busy={entries.loading}>
          {/* zero-height marker: once it passes under the top bar, the header is pinned */}
          <div ref={stickyMarker} className="table-sticky-marker" aria-hidden />
          <table className="table" data-stuck={headerStuck || undefined}>
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {listLoading
                ? Array.from({ length: 8 }, (_, i) => (
                    <tr key={i}>
                      {COLUMNS.map((c) => (
                        <td key={c}>
                          <Skeleton height={14} />
                        </td>
                      ))}
                    </tr>
                  ))
                : listRecords.map((r, i) => {
                    const inside = r.exitUtc == null;
                    return (
                      <tr
                        key={visitKey(r)}
                        className={`is-clickable ${listStale ? 'is-stale' : ''} ${openVisit?.key === visitKey(r) ? 'is-open' : ''}`}
                        style={{ ['--r' as string]: Math.min(i, 12) }}
                        // the whole row is a click target; the name is the keyboard one
                        onClick={(e) => {
                          const anchor = e.currentTarget.querySelector<HTMLElement>('.person__btn');
                          if (anchor) setOpenVisit((o) => (o?.key === visitKey(r) ? null : { key: visitKey(r), anchor }));
                        }}
                      >
                        <td>
                          <button
                            type="button"
                            className="person person__btn"
                            aria-haspopup="dialog"
                            aria-expanded={openVisit?.key === visitKey(r)}
                            aria-label={`${r.personName}: show visit details`}
                          >
                            <span className={`avatar avatar--${r.gender}`} aria-hidden>
                              {initial(r.personName)}
                            </span>
                            <span>{renderName(r.personName)}</span>
                          </button>
                        </td>
                        <td>
                          <span className={`chip chip--static chip--${r.gender}`}>{capitalize(r.gender)}</span>
                        </td>
                        <td>
                          <span className="zone">
                            <span className={`level-dot level-dot--${r.severity}`} title={`${r.severity} security`} />
                            {zoneShortName(r.zoneName, site!.name)}
                          </span>
                        </td>
                        <td className="nowrap">
                          <span className="tcell-time">
                            <span className="tcell-time__icon tcell-time__icon--in" aria-hidden>
                              <ArrowDownLeftIcon size={12} className="aicon" />
                            </span>
                            {timeOnly(r.entryUtc, tz, spansDays)}
                          </span>
                        </td>
                        <td className="nowrap">
                          {inside ? (
                            <span className="muted">—</span>
                          ) : (
                            <span className="tcell-time">
                              <span className="tcell-time__icon" aria-hidden>
                                <ArrowUpRightIcon size={12} className="aicon" />
                              </span>
                              {timeOnly(r.exitUtc, tz, spansDays)}
                            </span>
                          )}
                        </td>
                        <td className="nowrap">
                          {inside ? (
                            <span className="muted">In progress</span>
                          ) : (
                            <span className="dwell">
                              <span className="dwell__bar" aria-hidden>
                                <span style={{ width: `${Math.min(100, ((r.dwellMinutes ?? 0) / DWELL_BAR_MAX_MIN) * 100)}%` }} />
                              </span>
                              <span className="dwell__text">{formatDuration(r.dwellMinutes)}</span>
                            </span>
                          )}
                        </td>
                        <td>
                          {inside ? (
                            <span className="status status--inside">
                              <span className="status__dot" aria-hidden /> Inside
                            </span>
                          ) : (
                            <span className="status">Left</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
          {openListRecord && openVisit && listBox && (
            <VisitDetails
              key={openVisit.key}
              record={openListRecord}
              siteId={siteId}
              siteName={site!.name}
              tz={tz}
              now={Math.min(now, win.toUtc)}
              anchor={openVisit.anchor}
              container={listBox}
              onClose={closeVisit}
            />
          )}
        </div>
        )}

        <div>
          {listError && <ErrorState message={listError} onRetry={listReload} />}
          {listReady && !listLoading && !listError && listTotal === 0 && (
            <div className="table-empty">
              {filtering ? (
                <EmptyState>
                  <span>
                    No visitors match
                    {query ? <> “{query}”</> : null}
                    {zones.length + statuses.length + genders.length ? (query ? ' with these filters' : ' these filters') : ''}.
                  </span>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={clearFilters}>
                    Clear search and filters
                  </button>
                </EmptyState>
              ) : (
                <>
                  <EmptyState>
                    {span ? `No visits between ${formatSpan(span, tz)}.` : isFullDay(range) ? 'No visits recorded for this day.' : `No visits between ${formatRange(range)}.`}
                  </EmptyState>
                  {!span && isFullDay(range) && <LatestDataHint key={`${siteId}|${date}`} />}
                </>
              )}
            </div>
          )}
        </div>

        {listReady && listTotal > 0 && (
          <Pagination
            page={page}
            totalPages={listPages}
            totalRecords={listTotal}
            pageSize={pageSize}
            onPageChange={(p) => setPage(Math.min(Math.max(p, 1), listPages))}
            onPageSizeChange={setPageSize}
            disabled={fromAll ? all.loading && !all.data : entries.loading}
            unit={timeline ? (listTotal === 1 ? 'person' : 'people') : listTotal === 1 ? 'visit' : 'visits'}
          />
        )}
      </Card>
    </div>
  );
}
