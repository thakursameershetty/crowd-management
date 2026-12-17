import { createElement, useEffect, useMemo, useState } from 'react';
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
import { ElsewhereHint } from '../components/ElsewhereHint';
import { actionIcon, actionLabel, forSite, isEntryAction } from '../lib/alerts';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAlertPrefs } from '../lib/alert-prefs';
import { useRealtime } from '../context/SocketContext';

type Window = '5m' | '15m' | '1h' | 'all';
const WINDOWS: { value: Window; label: string; ms: number }[] = [
  { value: '5m', label: 'Last 5 minutes', ms: 5 * 60_000 },
  { value: '15m', label: 'Last 15 minutes', ms: 15 * 60_000 },
  { value: '1h', label: 'Last hour', ms: 60 * 60_000 },
  { value: 'all', label: 'Any time', ms: Infinity },
];
/** Render this many rows, then "Show more" (the feed keeps up to MAX_ALERTS). */
const PAGE = 100;

const rank = (action: string) => (action === 'crowding' ? 2 : isEntryAction(action) ? 0 : 1);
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
  const { attention: alerts, markRead, clearAttention, status } = useRealtime();
  const navigate = useNavigate();
  const { site } = useSite();
  const now = useNow(10_000);
  const [query, setQuery] = useState('');
  const [win, setWin] = useState<Window>('all');
  const [kinds, setKinds] = useState<string[]>([]);
  const prefs = useAlertPrefs();
  const [siteOnly, setSiteOnly] = useState(prefs.siteOnly);
  const [limit, setLimit] = useState(PAGE);

  // what the page shows counts as read; with "This site only", other sites stay unread
  useEffect(() => {
    markRead(siteOnly ? 'site' : 'all');
  }, [alerts.length, siteOnly, markRead]);


  // the alert types present (entry, exit, zone-exit…), entries first
  const kindsPresent = useMemo(
    // entries, then exits, then "filling up"
    () => [...new Set(alerts.map((a) => a.action))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)),
    [alerts],
  );

  const terms = searchTerms(query);
  const scoped = siteOnly ? forSite(alerts, site?.siteId) : alerts;
  const since = now - (WINDOWS.find((w) => w.value === win)?.ms ?? Infinity);
  const matched = scoped.filter(
    (a: AlertEvent) =>
      a.receivedAt >= since &&
      (!kinds.length || kinds.includes(a.action)) &&
      (!terms.length || matchesAll([a.personName, a.zoneName, a.siteName].filter(Boolean).join(' '), terms)),
  );
  const crowdingCount = matched.filter((a) => a.kind === 'crowding').length;
  const filtering = terms.length > 0 || kinds.length > 0 || win !== 'all';
  const reset = () => {
    setQuery('');
    setWin('all');
    setKinds([]);
  };

  // alerts turned off in Profile: there is no Alerts page
  if (!prefs.enabled) return <Navigate to="/dashboard" replace />;

  return (
    <Card
      title="Alerts"
      icon={BellIcon}
      className="alerts-page"
      stickyHead
      bar={
        <>
          <div className="alerts-page__bar">
            <SearchField value={query} onChange={setQuery} label="Search alerts by person or zone" placeholder="Search person or zone" className="alerts-page__search" />
            <Select<Window> label="Time" size="sm" value={win} onChange={setWin} options={WINDOWS.map(({ value, label }) => ({ value, label }))} align="end" />
            <Switch checked={siteOnly} onChange={setSiteOnly} label="This site only" />
          </div>

          <ElsewhereHint siteOnly={siteOnly} onShow={() => setSiteOnly(false)} />

          <div className="alerts-page__chips" role="group" aria-label="Filter alerts">
            {kindsPresent.map((k) => (
              <Chip key={k} pressed={kinds.includes(k)} onClick={() => setKinds((v) => toggle(v, k))}>
                <span className={`filter-chip__arrow ${k === 'crowding' ? 'is-crowding' : isEntryAction(k) ? 'is-entry' : 'is-exit'}`} aria-hidden>
                  {createElement(actionIcon(k), { size: 14, strokeWidth: 2.2 })}
                </span>
                {actionLabel(k)}
              </Chip>
            ))}
            {filtering && (
              <button type="button" className="alerts-page__reset" onClick={reset}>
                Reset
              </button>
            )}
          </div>
        </>
      }
      info={{
        label: 'About alerts',
        content: (
          <>
            What may need an operator's attention, from the live feed since you opened the app: anyone entering or leaving a high-security zone,
            and any zone filling up fast (10+ people and 30%+ within 10 minutes). Routine entries and exits are in the Visitor log.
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
        <button type="button" className="btn btn--ghost btn--sm" onClick={clearAttention} disabled={!alerts.length}>
          Clear all
        </button>
      }
    >

      {matched.length > 0 && (
        <p className="alerts-page__tally">
          <span className="is-high">{formatNumber(matched.length - crowdingCount)} high-security movements</span>
          <span className="is-crowding">{formatNumber(crowdingCount)} filling up</span>
        </p>
      )}

      {!scoped.length ? (
        <EmptyState>
          <strong>Nothing needs attention{siteOnly && site ? ` at ${site.name}` : ''} right now.</strong>
          <span>Movement in high-security zones and zones filling up fast appear here. Routine entries and exits are in the Visitor log.</span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/entries')}>
            Open Visitor log
          </button>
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
