import { useEffect, useMemo, useState } from 'react';
import type { AlertEvent } from '@/contracts';
import { useSite } from '@/modules/sites';
import { formatNumber } from '@/shared/lib/format';
import { highlight, matchesAll, searchTerms } from '@/shared/lib/search';
import { BellIcon } from '@/shared/icons/animated';
import { useNow } from '@/shared/hooks/useNow';
import { Card } from '@/shared/ui/Card';
import { SearchField } from '@/shared/ui/SearchField';
import { Select } from '@/shared/ui/Select';
import { EmptyState } from '@/shared/ui/StateViews';
import { Switch } from '@/shared/ui/Switch';
import { AlertRow } from '../components/AlertRow';
import { actionLabel, forSite, isEntryAction } from '../lib/alerts';
import { useRealtime } from '../context/SocketContext';

type Window = '5m' | '15m' | '1h' | 'all';
const WINDOWS: { value: Window; label: string; ms: number }[] = [
  { value: '5m', label: 'Last 5 minutes', ms: 5 * 60_000 },
  { value: '15m', label: 'Last 15 minutes', ms: 15 * 60_000 },
  { value: '1h', label: 'Last hour', ms: 60 * 60_000 },
  { value: 'all', label: 'Any time', ms: Infinity },
];
const LEVELS = ['high', 'medium', 'low'] as const;
/** Render this many rows, then "Show more" (the feed keeps up to MAX_ALERTS). */
const PAGE = 100;

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** A pressable filter chip. */
function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`filter-chip ${pressed ? 'is-on' : ''}`} aria-pressed={pressed} onClick={onClick}>
      {children}
    </button>
  );
}

/** Every alert received since the app was opened: search, filter by time, type, zone level and site. */
export function AlertsPage() {
  const { alerts, markAllRead, clearAlerts, status } = useRealtime();
  const { site } = useSite();
  const now = useNow(10_000);
  const [query, setQuery] = useState('');
  const [win, setWin] = useState<Window>('all');
  const [kinds, setKinds] = useState<string[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [siteOnly, setSiteOnly] = useState(true);
  const [limit, setLimit] = useState(PAGE);

  // this page shows everything, so nothing stays unread while it is open
  useEffect(() => {
    markAllRead();
  }, [alerts.length, markAllRead]);

  // the alert types present (entry, exit, zone-exit…), entries first
  const kindsPresent = useMemo(
    () => [...new Set(alerts.map((a) => a.action))].sort((a, b) => Number(isEntryAction(b)) - Number(isEntryAction(a)) || a.localeCompare(b)),
    [alerts],
  );

  const terms = searchTerms(query);
  const scoped = siteOnly ? forSite(alerts, site?.siteId) : alerts;
  const since = now - (WINDOWS.find((w) => w.value === win)?.ms ?? Infinity);
  const matched = scoped.filter(
    (a: AlertEvent) =>
      a.receivedAt >= since &&
      (!kinds.length || kinds.includes(a.action)) &&
      (!levels.length || levels.includes(a.severity)) &&
      (!terms.length || matchesAll([a.personName, a.zoneName, a.siteName].filter(Boolean).join(' '), terms)),
  );
  const entries = matched.filter((a) => isEntryAction(a.action)).length;
  const filtering = terms.length > 0 || kinds.length > 0 || levels.length > 0 || win !== 'all';
  const reset = () => {
    setQuery('');
    setWin('all');
    setKinds([]);
    setLevels([]);
  };

  return (
    <Card
      title="Alerts"
      icon={BellIcon}
      className="alerts-page"
      info={{
        label: 'About alerts',
        content: (
          <>
            Every entry and exit reported over the live feed since you opened the app (up to the last 500). Search by person or zone, and narrow by
            time, type, zone level and site.
          </>
        ),
      }}
      subtitle={
        <>
          {filtering ? `${formatNumber(matched.length)} of ${formatNumber(scoped.length)}` : formatNumber(scoped.length)} alerts
          {siteOnly && site ? ` at ${site.name}` : ' across all sites'}
          {status === 'connected' ? ' · live' : ` · ${status}`}
        </>
      }
      actions={
        <button type="button" className="btn btn--ghost btn--sm" onClick={clearAlerts} disabled={!alerts.length}>
          Clear all
        </button>
      }
    >
      <div className="alerts-page__bar">
        <SearchField value={query} onChange={setQuery} label="Search alerts by person or zone" placeholder="Search person or zone" className="alerts-page__search" />
        <Select<Window> label="Time" size="sm" value={win} onChange={setWin} options={WINDOWS.map(({ value, label }) => ({ value, label }))} align="end" />
        <Switch checked={siteOnly} onChange={setSiteOnly} label="This site only" />
      </div>

      <div className="alerts-page__chips" role="group" aria-label="Filter alerts">
        {kindsPresent.map((k) => (
          <Chip key={k} pressed={kinds.includes(k)} onClick={() => setKinds((v) => toggle(v, k))}>
            <span className={`filter-chip__arrow ${isEntryAction(k) ? 'is-entry' : 'is-exit'}`} aria-hidden>
              {isEntryAction(k) ? '↙' : '↗'}
            </span>
            {actionLabel(k)}
          </Chip>
        ))}
        {kindsPresent.length > 0 && <span className="alerts-page__sep" aria-hidden />}
        {LEVELS.map((l) => (
          <Chip key={l} pressed={levels.includes(l)} onClick={() => setLevels((v) => toggle(v, l))}>
            <span className={`level-dot level-dot--${l}`} aria-hidden />
            {actionLabel(l)}
          </Chip>
        ))}
        {filtering && (
          <button type="button" className="alerts-page__reset" onClick={reset}>
            Reset
          </button>
        )}
      </div>

      {matched.length > 0 && (
        <p className="alerts-page__tally">
          <span className="is-entry">{formatNumber(entries)} in</span>
          <span className="is-exit">{formatNumber(matched.length - entries)} out</span>
        </p>
      )}

      {!scoped.length ? (
        <EmptyState>
          No alerts yet{siteOnly && site ? ` at ${site.name}` : ''}. They appear here as people enter and leave.
        </EmptyState>
      ) : !matched.length ? (
        <EmptyState>
          No alerts match these filters.
          <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
            Reset filters
          </button>
        </EmptyState>
      ) : (
        <>
          <ul className="alerts-page__list" aria-live="polite" aria-relevant="additions">
            {matched.slice(0, limit).map((a) => (
              <AlertRow key={a.id} alert={a} now={now} showSite={!siteOnly} name={a.personName ? highlight(a.personName, terms) : undefined} />
            ))}
          </ul>
          {matched.length > limit && (
            <button type="button" className="btn btn--ghost btn--sm alerts-page__more" onClick={() => setLimit((n) => n + PAGE)}>
              Show {formatNumber(Math.min(PAGE, matched.length - limit))} more
            </button>
          )}
        </>
      )}
    </Card>
  );
}
