import { useEffect, useState } from 'react';
import { hasSession, switchSource, useAuth } from '@/modules/auth';
import { Switch } from '@/shared/ui/Switch';
import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { Pref, SettingsSection } from '@/shared/ui/Pref';
import { API_BASE_URL, DATA_SOURCE, DEFAULT_DATA_SOURCE, type DataSource } from '@/core/config';
import { MOCK_USERS } from '@/core/mock/mock-api';
import { capitalize } from '@/shared/lib/format';
import { AlertSettings } from '@/modules/realtime';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import { clearSavedData, savedDataEnabled, savedDataInfo, setSavedDataEnabled, useSavedDataVersion } from '@/shared/hooks/useAsync';

/* ══ Profile ════════════════════════════════════════════════════════
   One settings page: who is signed in at the top, then the settings as one
   surface of rows (what it does on the left, its control on the right), in
   sections. On wide screens a list of the sections sits beside them. */

const SOURCES: Record<DataSource, { name: string; about: string }> = {
  api: {
    name: 'Live API',
    about: 'The real Kloudspot backend, with live entries and exits over the socket. History only goes back as far as the server keeps it.',
  },
  mock: {
    name: 'Demo data',
    about: 'Simulated in your browser: realistic visits for every site, with weeks of history and a live feed. Nothing is sent to a server.',
  },
};

const SECTIONS = [
  { id: 'data', label: 'Data' },
  { id: 'notifications', label: 'Notifications' },
];

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function ProfilePage() {
  const { user, logout } = useAuth();
  const now = useNow(30_000);
  const minsLeft = user?.exp ? Math.max(0, Math.round((user.exp * 1000 - now) / 60_000)) : null;
  const initial = (user?.name || user?.email || '?')[0].toUpperCase();
  const usingDemo = DATA_SOURCE === 'mock';
  const active = useActiveSection();

  return (
    <div className="settings">
      <header className="settings__hero">
        <span className="settings__avatar" aria-hidden>
          {initial}
        </span>
        <div className="settings__who">
          <div className="settings__name-row">
            <h2 className="settings__name">{user?.name || 'User'}</h2>
            {user?.role && <span className="chip chip--static">{capitalize(user.role)}</span>}
          </div>
          <p className="settings__email">{user?.email}</p>
          <p className="settings__meta">
            <span className={`settings__source ${usingDemo ? 'is-demo' : 'is-live'}`}>
              <span className="settings__source-dot" aria-hidden />
              {SOURCES[DATA_SOURCE].name}
            </span>
            {user?.exp && (
              <span>
                Session ends {formatClockIn(user.exp * 1000, tz)}
                <span className="muted"> · {minsLeft! < 60 ? `in ${minsLeft} min` : `in ${Math.round(minsLeft! / 60)} h`}</span>
              </span>
            )}
          </p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm settings__signout" onClick={() => logout()}>
          Sign out
        </button>
      </header>

      <div className="settings__body">
        <nav className="settings__nav" aria-label="Settings sections">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className={active === s.id ? 'is-active' : undefined} aria-current={active === s.id ? 'true' : undefined}>
              {s.label}
            </a>
          ))}
        </nav>

        <div className="settings__panel">
          <SettingsSection id="data" title="Data" subtitle="Where the numbers come from, and how they load">
            <DataSourcePref />
            <SavedDataPrefs />
          </SettingsSection>
          <AlertSettings />
        </div>
      </div>
    </div>
  );
}

/** Which section is in view, for the list beside them. */
function useActiveSection() {
  const [active, setActive] = useState(SECTIONS[0].id);
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      // a section counts as current while it crosses the upper part of the screen
      { rootMargin: '-30% 0px -60% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return active;
}

/** Live API or demo data. Switching reloads the app onto the other source. */
function DataSourcePref() {
  const { user } = useAuth();
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usingDemo = DATA_SOURCE === 'mock';
  const other: DataSource = usingDemo ? 'api' : 'mock';
  // a demo session can be made on the spot for the demo's own accounts
  const demoAccount = MOCK_USERS.find((u) => u.email === user?.email?.toLowerCase());
  const needsSignIn = other === 'api' ? !hasSession('api') : !hasSession('mock') && !demoAccount;

  const change = async (next: DataSource) => {
    if (next === DATA_SOURCE) return;
    setSwitching(true);
    setError(null);
    try {
      await switchSource(next, user?.email);
    } catch (e) {
      setSwitching(false);
      setError(e instanceof Error ? e.message : 'Could not switch the data source.');
    }
  };

  return (
    <>
      <Pref
        title="Data source"
        about={
          <>
            <p>{SOURCES[DATA_SOURCE].about}</p>
            <p className="settings__hint">
              <span className={`settings__source-dot ${usingDemo ? 'is-demo' : 'is-live'}`} aria-hidden />
              {usingDemo ? 'Generated in this browser' : `Connected to ${API_BASE_URL.replace(/^https?:\/\//, '')}`}
            </p>
          </>
        }
      >
        <div className="settings__control-col">
          <SegmentedControl<DataSource>
            label="Data source"
            size="sm"
            value={DATA_SOURCE}
            onChange={change}
            options={[
              { value: 'api', label: 'Live API' },
              { value: 'mock', label: 'Demo data' },
            ]}
          />
        </div>
      </Pref>
      <div className="settings__note" role="status">
        {switching ? (
          <>
            <span className="spinner spinner--xs" aria-hidden /> Switching…
          </>
        ) : (
          `Switching reloads the app. ${
            needsSignIn
              ? `You'll be asked to sign in to ${other === 'api' ? 'the live API' : 'the demo data (test@test.com / 1234567890)'}.`
              : `You stay signed in, so it's instant.`
          }`
        )}
        {DATA_SOURCE !== DEFAULT_DATA_SOURCE && !switching && (
          <>
            {' '}
            <button type="button" className="link-btn" onClick={() => change(DEFAULT_DATA_SOURCE)}>
              Reset to this build's default ({SOURCES[DEFAULT_DATA_SOURCE].name})
            </button>
          </>
        )}
      </div>
      {error && (
        <p className="settings__note settings__note--error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** "Show saved data first": the browser keeps the last results, so a refresh
    shows them at once while the latest load behind them. */
function SavedDataPrefs() {
  useSavedDataVersion(); // re-read below when the setting or the store changes
  const now = useNow(30_000);
  const on = savedDataEnabled();
  const { count, bytes, oldest } = savedDataInfo();
  const size = bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  const age = oldest ? Math.round((now - oldest) / 60_000) : null;

  return (
    <>
      <Pref
        title="Show saved data first"
        about={
          on
            ? 'A refresh shows the last numbers this browser loaded right away, and an Updating pill shows while the latest replace them. Kept for a day, only in this browser, deleted on sign-out.'
            : 'Every refresh waits for the server before showing anything. Turn on to see the last numbers right away.'
        }
      >
        <Switch checked={on} onChange={setSavedDataEnabled} label="Show saved data first" />
      </Pref>
      {on && (
        <Pref
          title="Saved data"
          about={
            count
              ? `${count} saved ${count === 1 ? 'result' : 'results'} · ${size}${age != null ? ` · oldest ${age < 1 ? 'just now' : age < 60 ? `${age} min ago` : `${Math.round(age / 60)} h ago`}` : ''}`
              : 'Nothing saved yet: open a page and its numbers are kept for next time.'
          }
        >
          {count > 0 && (
            <button type="button" className="btn btn--ghost btn--sm" onClick={clearSavedData}>
              Clear
            </button>
          )}
        </Pref>
      )}
    </>
  );
}
