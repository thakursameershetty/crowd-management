import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Card } from '@/shared/ui/Card';
import { CalendarDaysIcon, CheckIcon, ChevronLeftIcon, ClockIcon, MapPinIcon } from '@/shared/icons/animated';
import { Pagination } from '@/shared/ui/Pagination';
import { EmptyState, ErrorState, Skeleton } from '@/shared/ui/StateViews';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { useSite } from '@/modules/sites';
import type { EntryRecord } from '@/contracts';
import { downloadBlob, downloadCsv, localStamp, slug, toCsv } from '@/shared/lib/csv';
import { toXlsx } from '@/shared/lib/xlsx';
import { ExportMenu, type ExportFormat } from '../components/LogToolbar';
import { capitalize, formatDuration, formatNumber, formatShortDate, zoneShortName } from '@/shared/lib/format';
import { addDays } from '@/shared/lib/time';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import { localDate, usePersonVisits, visitMinutes } from '../hooks/usePersonVisits';

/* ══ A visitor's history ════════════════════════════════════════════
   Everything one person did at a site over the last 7, 14 or 30 days: who
   they are and whether they are inside now, four figures (visits, time
   inside, a typical visit, when they usually come), each day as a 24-hour
   strip, when in the day they arrive, which zones they spend their time in,
   and every visit, grouped by day.

   Opened from a visit's details (`/entries/person/:personId?site=…&to=…`);
   the clicked visit comes along in the route state so the header shows at
   once, and the days load newest first behind it. */

const PERIODS = [
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
] as const;
type Period = (typeof PERIODS)[number]['value'];
const LEVELS = ['high', 'medium', 'low'] as const;

const initial = (name: string) => name.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, '')[0] ?? '?';
const trimSecs = (s: string) => s.replace(/ \d+s$/, '');

export function PersonPage() {
  const { personId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { sites, site, setSiteId, today } = useSite();
  const now = useNow(30_000);

  // the history belongs to one site: follow the link's site if it isn't the selected one
  const siteParam = params.get('site');
  useEffect(() => {
    if (siteParam && site && siteParam !== site.siteId && sites.some((s) => s.siteId === siteParam)) setSiteId(siteParam);
  }, [siteParam, site, sites, setSiteId]);

  const tz = site!.timezone;
  const end = params.get('to') && params.get('to')! <= today ? params.get('to')! : today;
  const period: Period = (PERIODS.find((p) => p.value === params.get('days'))?.value ?? '30') as Period;
  const seed = (location.state as { record?: EntryRecord } | null)?.record;
  const fromLog = (location.state as { fromLog?: boolean } | null)?.fromLog;

  const h = usePersonVisits({ siteId: site!.siteId, personId, tz, end, count: Number(period), seed: seed?.personId === personId ? seed : undefined });
  const person = h.visits[0] ?? seed;
  const done = h.pending === 0;

  const setPeriod = (p: Period) => {
    const next = new URLSearchParams(window.location.search);
    if (p === '30') next.delete('days');
    else next.set('days', p);
    setParams(next, { replace: true, state: location.state });
  };

  /* ── the figures ── */
  const stats = useMemo(() => {
    const v = h.visits;
    const mins = v.map((x) => visitMinutes(x, now));
    const total = mins.reduce((s, m) => s + m, 0);
    const done = v.filter((x) => x.exitUtc != null).map((x) => x.dwellMinutes ?? 0).sort((a, b) => a - b);
    const median = done.length ? done[Math.floor(done.length / 2)] : null;
    const longest = done.length ? done[done.length - 1] : null;
    const dayCount = new Set(v.map((x) => localDate(x.entryUtc, tz))).size;
    // arrivals per hour of day
    const byHour = Array.from({ length: 24 }, () => 0);
    for (const x of v) byHour[Number(formatClockIn(x.entryUtc, tz).slice(0, 2))]++;
    // the busiest two-hour stretch to arrive in
    let best = 0;
    for (let i = 1; i < 24; i++) if (byHour[i] + byHour[(i + 1) % 24] > byHour[best] + byHour[(best + 1) % 24]) best = i;
    const usual = v.length >= 3 ? best : null;
    // time spent per security level
    const byLevel = Object.fromEntries(LEVELS.map((l) => [l, { mins: 0, visits: 0, zone: '' }])) as Record<(typeof LEVELS)[number], { mins: number; visits: number; zone: string }>;
    v.forEach((x, i) => {
      const b = byLevel[x.severity as (typeof LEVELS)[number]];
      if (!b) return;
      b.mins += mins[i];
      b.visits++;
      b.zone = x.zoneName;
    });
    return { total, median, longest, dayCount, byHour, usual, byLevel };
  }, [h.visits, now, tz]);

  /* the days the site has records for (older ones are known to be empty) */
  const shownDays = h.recordsFrom ? h.days.filter((d) => d >= h.recordsFrom!) : h.days;
  const byDay = useMemo(() => {
    const m = new Map<string, EntryRecord[]>();
    for (const v of h.visits) {
      const d = localDate(v.entryUtc, tz);
      m.set(d, [...(m.get(d) ?? []), v]);
    }
    return m;
  }, [h.visits, tz]);

  /* ── paging: by visits, kept in their days ── */
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [personId, period]);
  const totalPages = Math.max(1, Math.ceil(h.visits.length / pageSize));
  const pageVisits = h.visits.slice((page - 1) * pageSize, page * pageSize);

  /* The page's days, newest first: each day with its visits on this page (a
     day split across pages says "continued"), and runs of days without a
     visit folded into one row. Quiet days newer than the first visit show on
     the first page, older ones (and days still loading) on the last. */
  const pageRuns = useMemo(() => {
    type Run = { kind: 'day'; days: [string]; visits: EntryRecord[]; continued: boolean } | { kind: 'gap'; days: string[] };
    const onPage = new Map<string, EntryRecord[]>();
    for (const v of pageVisits) {
      const d = localDate(v.entryUtc, tz);
      onPage.set(d, [...(onPage.get(d) ?? []), v]);
    }
    const pageDays = [...onPage.keys()];
    const newest = pageDays[0];
    const oldest = pageDays[pageDays.length - 1];
    const out: Run[] = [];
    for (const d of shownDays) {
      const inRange = (page === 1 || d <= newest) && (page === totalPages || d >= oldest);
      if (!inRange) continue;
      const vs = onPage.get(d);
      const loading = h.logs[h.days.indexOf(d)] == null;
      if (vs || loading || d === today) {
        if (vs || loading || page === 1) {
          const first = vs?.[0];
          const continued = !!first && byDay.get(d)?.[0] !== first;
          out.push({ kind: 'day', days: [d], visits: vs ?? [], continued });
        }
        continue;
      }
      if (byDay.get(d)?.length) continue; // its visits are on another page
      const prev = out[out.length - 1];
      if (prev?.kind === 'gap') prev.days.push(d);
      else out.push({ kind: 'gap', days: [d] });
    }
    return out;
  }, [pageVisits, shownDays, page, totalPages, h.logs, h.days, byDay, today, tz]);

  const dayLabel = (d: string) => (d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : formatShortDate(d));
  const minuteOfDay = (t: number) => {
    const [hh, mm] = formatClockIn(t, tz).split(':').map(Number);
    return hh * 60 + mm;
  };

  const [copied, setCopied] = useState(false);
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(personId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the id stays visible and selectable */
    }
  };

  const exportFile = (format: ExportFormat) => {
    const header = ['Visitor', 'Zone', 'Security level', `Entered (${tz})`, `Left (${tz})`, 'Duration (min)', 'Status'];
    const table = h.visits.map((r) => [
      r.personName,
      zoneShortName(r.zoneName, site!.name),
      capitalize(r.severity),
      localStamp(r.entryUtc, tz),
      localStamp(r.exitUtc, tz),
      r.dwellMinutes == null ? null : Math.round(r.dwellMinutes * 10) / 10,
      r.exitUtc == null ? 'Inside' : 'Left',
    ]);
    const name = `${slug(person?.personName ?? 'visitor')}-${slug(site!.name)}-last-${period}-days`;
    if (format === 'xlsx') downloadBlob(`${name}.xlsx`, toXlsx(person?.personName ?? 'Visits', header, table));
    else downloadCsv(`${name}.csv`, toCsv(header, table));
  };


  /* a strip mark jumps to its visit: onto its page, then into view */
  const [flash, setFlash] = useState<number | null>(null);
  const jumpTo = (entryUtc: number) => {
    const idx = h.visits.findIndex((v) => v.entryUtc === entryUtc);
    if (idx >= 0) setPage(Math.floor(idx / pageSize) + 1);
    setFlash(entryUtc);
    window.setTimeout(() => setFlash((f) => (f === entryUtc ? null : f)), 1600);
  };
  useEffect(() => {
    if (flash != null) document.getElementById(`visit-${flash}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [flash, page]);

  const back = () => (fromLog && window.history.length > 1 ? navigate(-1) : navigate('/entries'));
  const current = h.visits.find((v) => v.exitUtc == null);
  const last = h.visits[0];
  const periodLabel = `last ${period} days`;

  if (h.error && !h.visits.length) {
    return (
      <div className="pp">
        <BackLink onBack={back} />
        <ErrorState message={`Couldn't load this visitor's history · ${h.error}`} onRetry={h.retry} />
      </div>
    );
  }

  const noVisits = done && !h.visits.length;
  const maxHour = Math.max(1, ...stats.byHour);
  const levelTotal = LEVELS.reduce((s, l) => s + stats.byLevel[l].mins, 0);

  return (
    <div className="pp">
      <BackLink onBack={back} />

      {/* ── who ── */}
      <section className="card pp-head" aria-label="Visitor">
        {person ? (
          <>
            <span className={`avatar avatar--${person.gender} pp-head__avatar`} aria-hidden>
              {initial(person.personName)}
            </span>
            <div className="pp-head__who">
              <h2>{person.personName}</h2>
              <div className="pp-head__meta">
                <span className={`chip chip--static chip--${person.gender}`}>{capitalize(person.gender)}</span>
                {current ? (
                  <span className="pp-status is-inside">
                    <span className="status__dot" aria-hidden /> Inside now · {zoneShortName(current.zoneName, site!.name)} since {formatClockIn(current.entryUtc, tz)}
                  </span>
                ) : last ? (
                  <span className="pp-status">
                    Last seen {dayLabel(localDate(last.exitUtc ?? last.entryUtc, tz))} · {formatClockIn(last.exitUtc ?? last.entryUtc, tz)}
                  </span>
                ) : null}
                <span className="pp-head__id">
                  <code title={personId}>{personId.slice(0, 8)}…</code>
                  <button type="button" className="vd__copy" onClick={copyId} aria-label="Copy person ID">
                    {copied ? (
                      <>
                        <CheckIcon size={12} /> Copied
                      </>
                    ) : (
                      'Copy ID'
                    )}
                  </button>
                </span>
              </div>
            </div>
          </>
        ) : (
          <>
            <Skeleton height={56} width={56} radius={99} />
            <div className="pp-head__who">
              <Skeleton height={22} width={220} />
              <Skeleton height={14} width={320} />
            </div>
          </>
        )}
        <div className="pp-head__actions">
          <SegmentedControl size="sm" label="Period" value={period} onChange={setPeriod} options={PERIODS.map((p) => ({ ...p }))} />
          <ExportMenu onExport={exportFile} busy={false} disabled={!h.visits.length} what={`${formatNumber(h.visits.length)} ${h.visits.length === 1 ? 'visit' : 'visits'}`} />
        </div>
      </section>

      {/* ── the figures ── */}
      <div className="pp-stats" aria-live="polite">
        <Stat label="Visits" loading={!done && !h.visits.length}>
          <strong>{formatNumber(h.visits.length)}</strong>
          <span>
            on {stats.dayCount} of {shownDays.length} {shownDays.length === 1 ? 'day' : 'days'}
          </span>
        </Stat>
        <Stat label="Time inside" loading={!done && !h.visits.length}>
          <strong>{trimSecs(formatDuration(stats.total))}</strong>
          <span>{stats.dayCount ? `~${trimSecs(formatDuration(stats.total / stats.dayCount))} on a visit day` : 'no visits'}</span>
        </Stat>
        <Stat label="Typical visit" loading={!done && !h.visits.length}>
          <strong>{stats.median != null ? trimSecs(formatDuration(stats.median)) : '—'}</strong>
          <span>{stats.longest != null ? `longest ${trimSecs(formatDuration(stats.longest))}` : 'none finished yet'}</span>
        </Stat>
        <Stat label="Usually arrives" loading={!done && !h.visits.length}>
          <strong>{stats.usual != null ? `${String(stats.usual).padStart(2, '0')}:00–${String((stats.usual + 2) % 24).padStart(2, '0')}:00` : '—'}</strong>
          <span>{stats.usual != null ? 'their busiest two hours' : 'needs a few visits'}</span>
        </Stat>
      </div>

      {noVisits ? (
        <Card title="Visits" icon={CalendarDaysIcon}>
          <EmptyState>No visits by this person at {site!.name} in the {periodLabel}.</EmptyState>
        </Card>
      ) : (
        <>
          <div className="pp-grid">
            {/* ── when in the day ── */}
            <Card
              title="Time of day"
              subtitle="When their visits start"
              icon={ClockIcon}
              className="pp-hours"
              info={{
                label: 'What does Time of day show?',
                content: (
                  <>
                    How many of this person's visits <strong>started in each hour</strong> of the day, over the period picked above. The
                    two hours in full blue are their <strong>busiest two hours</strong> to arrive (the "Usually arrives" figure).
                  </>
                ),
              }}
            >
              <div className="pp-hours__bars" role="img" aria-label={`Visits by start hour: ${stats.byHour.map((n, i) => (n ? `${String(i).padStart(2, '0')}:00 ${n}` : '')).filter(Boolean).join(', ')}`}>
                {stats.byHour.map((n, i) => (
                  <span key={i} className={`pp-hours__bar ${stats.usual != null && (i === stats.usual || i === (stats.usual + 1) % 24) ? 'is-usual' : ''}`} title={`${String(i).padStart(2, '0')}:00 · ${n} ${n === 1 ? 'visit' : 'visits'}`}>
                    <i style={{ height: n ? `${Math.max(6, (n / maxHour) * 100)}%` : 0 }} />
                  </span>
                ))}
              </div>
              <div className="pp-hours__axis" aria-hidden>
                {['00', '06', '12', '18', '24'].map((t) => (
                  <span key={t}>{t}</span>
                ))}
              </div>
            </Card>

            {/* ── where ── */}
            <Card
              title="Zones"
              subtitle="Share of their time inside"
              icon={MapPinIcon}
              className="pp-zones"
              info={{
                label: 'What does Zones show?',
                content: (
                  <>
                    Where this person <strong>spends their time</strong>: the bar splits their total time inside by the{' '}
                    <strong>security level</strong> of the zone they were in, and each row gives the number of visits and the share of
                    time. Colours show the security level, not how busy a zone is.
                  </>
                ),
              }}
            >
              <div className="pp-zones__bar" aria-hidden>
                {LEVELS.map((l) =>
                  stats.byLevel[l].mins > 0 ? <i key={l} className={`pp-zones__seg pp-zones__seg--${l}`} style={{ flexGrow: stats.byLevel[l].mins }} /> : null,
                )}
              </div>
              <ul className="pp-zones__list">
                {LEVELS.map((l) => {
                  const b = stats.byLevel[l];
                  return (
                    <li key={l} className={b.visits ? '' : 'is-empty'}>
                      <span className={`level-dot level-dot--${l}`} aria-hidden />
                      <span className="pp-zones__name">{capitalize(l)} security</span>
                      <span className="pp-zones__visits">
                        {b.visits} {b.visits === 1 ? 'visit' : 'visits'}
                      </span>
                      <strong>{levelTotal ? Math.round((b.mins / levelTotal) * 100) : 0}%</strong>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>

          {/* ── every visit, day by day: each day's 24-hour strip, then its visits ── */}
          <Card
            title="Visits"
            info={{
              label: 'What does Visits show?',
              content: (
                <>
                  Every visit by this person in the period, <strong>day by day, newest first</strong>. Each day starts with a{' '}
                  <strong>24-hour strip</strong> (midnight to midnight) with a mark for each visit, coloured by the zone's security level;
                  click a mark to jump to that visit. Days without a visit are folded into one dashed row.
                </>
              ),
            }}
            subtitle={h.pending ? 'Loading earlier days…' : `Day by day, newest first · ${periodLabel}`}
            icon={CalendarDaysIcon}
            className="table-card pp-visits"
          >
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {['Zone', 'Entered', 'Left', 'Duration', 'Status'].map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {!h.visits.length ? (
                    Array.from({ length: 6 }, (_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 5 }, (_, k) => (
                          <td key={k}>
                            <Skeleton height={14} />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <>
                      {/* the hours, lined up with every day's strip */}
                      <tr className="pp-axisrow" aria-hidden>
                        <td colSpan={5}>
                          <div className="pp-dayhead">
                            <span />
                            <span className="pp-days__hours">
                              {[0, 6, 12, 18, 24].map((t) => (
                                <i key={t} style={{ left: `${(t / 24) * 100}%` }}>
                                  {String(t).padStart(2, '0')}
                                </i>
                              ))}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {pageRuns.map((run) => {
                        if (run.kind === 'gap') {
                          const span = run.days.length;
                          return (
                            <tr key={`gap-${run.days[0]}`} className="pp-gaprow">
                              <td colSpan={5}>
                                <div className="pp-gap">
                                  <span className="pp-gap__line" aria-hidden />
                                  <span>
                                    No visits · {formatShortDate(run.days[span - 1])}
                                    {span > 1 ? ` – ${formatShortDate(run.days[0])} (${span} days)` : ''}
                                  </span>
                                  <span className="pp-gap__line" aria-hidden />
                                </div>
                              </td>
                            </tr>
                          );
                        }
                        const d = run.days[0];
                        const waiting = h.logs[h.days.indexOf(d)] == null;
                        const all = byDay.get(d) ?? [];
                        const shown = run.visits;
                        const dayMins = all.reduce((s, v) => s + visitMinutes(v, now), 0);
                        return [
                          <tr key={`day-${d}`} className={`pp-dayrow ${waiting ? 'is-waiting' : ''}`}>
                            <th colSpan={5} scope="rowgroup">
                              <div className="pp-dayhead">
                                <span className="pp-dayhead__label">
                                  <b>{dayLabel(d)}</b>
                                  <span className="muted">
                                    {waiting
                                      ? 'loading…'
                                      : all.length
                                        ? `${all.length} ${all.length === 1 ? 'visit' : 'visits'} · ${trimSecs(formatDuration(dayMins))}${run.continued ? ' · continued' : ''}`
                                        : 'no visits yet'}
                                  </span>
                                </span>
                                <span className="vh__strip pp-day__strip">
                                  {[6, 12, 18].map((t) => (
                                    <i key={t} className="pp-day__tick" style={{ left: `${(t / 24) * 100}%` }} aria-hidden />
                                  ))}
                                  {all.map((v) => {
                                    const start = minuteOfDay(v.entryUtc);
                                    return (
                                      <button
                                        type="button"
                                        key={v.entryUtc}
                                        className={`vh__mark vh__mark--${v.severity} pp-day__mark ${v.exitUtc == null ? 'is-live' : ''} ${flash === v.entryUtc ? 'is-flash' : ''}`}
                                        style={{ left: `${(start / 1440) * 100}%`, width: `max(4px, ${(Math.min(visitMinutes(v, now), 1440 - start) / 1440) * 100}%)` }}
                                        title={`${formatClockIn(v.entryUtc, tz)}–${v.exitUtc == null ? 'now' : formatClockIn(v.exitUtc, tz)} · ${zoneShortName(v.zoneName, site!.name)}`}
                                        aria-label={`${dayLabel(d)} ${formatClockIn(v.entryUtc, tz)}, ${zoneShortName(v.zoneName, site!.name)}: show this visit`}
                                        onClick={() => jumpTo(v.entryUtc)}
                                      />
                                    );
                                  })}
                                </span>
                              </div>
                            </th>
                          </tr>,
                          ...shown.map((v) => {
                            const inside = v.exitUtc == null;
                            return (
                              <tr key={v.entryUtc} id={`visit-${v.entryUtc}`} className={`${flash === v.entryUtc ? 'is-flash' : ''} ${seed?.entryUtc === v.entryUtc ? 'is-seed' : ''}`}>
                                <td>
                                  <span className="pp-zone">
                                    <span className={`level-dot level-dot--${v.severity}`} aria-hidden />
                                    {zoneShortName(v.zoneName, site!.name)}
                                    {seed?.entryUtc === v.entryUtc && <span className="pp-tag">This visit</span>}
                                  </span>
                                </td>
                                <td className="num">{formatClockIn(v.entryUtc, tz, true)}</td>
                                <td className="num">{inside ? <span className="muted">—</span> : formatClockIn(v.exitUtc!, tz, true)}</td>
                                <td className="num">{formatDuration(visitMinutes(v, now))}</td>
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
                          }),
                        ];
                      })}
                    </>
                  )}
                </tbody>
              </table>
            </div>
            {h.recordsFrom && h.recordsFrom > h.days[h.days.length - 1] && page === totalPages && (
              <p className="pp-note pp-note--pad">The site's records start on {formatShortDate(h.recordsFrom)}, so there's nothing earlier to show.</p>
            )}
            {h.visits.length > 0 && (
              <Pagination
                page={page}
                totalPages={totalPages}
                totalRecords={h.visits.length}
                pageSize={pageSize}
                onPageChange={(p) => setPage(Math.min(Math.max(p, 1), totalPages))}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
                unit={h.visits.length === 1 ? 'visit' : 'visits'}
              />
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" className="pp-back" onClick={onBack}>
      <ChevronLeftIcon size={16} /> Visitor log
    </button>
  );
}

function Stat({ label, loading, children }: { label: string; loading: boolean; children: React.ReactNode }) {
  return (
    <div className="card pp-stat">
      <span className="pp-stat__label">{label}</span>
      {loading ? (
        <>
          <Skeleton height={28} width="60%" />
          <Skeleton height={10} width="80%" />
        </>
      ) : (
        <div className="pp-stat__value">{children}</div>
      )}
    </div>
  );
}
