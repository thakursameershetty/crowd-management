import { useState } from 'react';
import { hasSession, switchSource, useAuth } from '@/modules/auth';
import { Card } from '@/shared/ui/Card';
import { ClockIcon, RadioIcon, UsersIcon } from '@/shared/icons/animated';
import { Switch } from '@/shared/ui/Switch';
import { API_BASE_URL, DATA_SOURCE, DEFAULT_DATA_SOURCE, type DataSource } from '@/core/config';
import { MOCK_USERS } from '@/core/mock/mock-api';
import { capitalize } from '@/shared/lib/format';
import { AlertSettings } from '@/modules/realtime';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import { clearSavedData, savedDataEnabled, savedDataInfo, setSavedDataEnabled, useSavedDataVersion } from '@/shared/hooks/useAsync';

/* ══ Profile ════════════════════════════════════════════════════════
   Who is signed in, and where the data comes from. The data-source switch
   flips between the live Kloudspot API and the in-browser demo data; the
   choice is kept in this browser and the app reloads onto it. */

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

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function ProfilePage() {
  const { user, logout } = useAuth();
  const now = useNow(30_000);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usingDemo = DATA_SOURCE === 'mock';
  const other: DataSource = usingDemo ? 'api' : 'mock';
  // a demo session can be made on the spot for the demo's own accounts
  const demoAccount = MOCK_USERS.find((u) => u.email === user?.email?.toLowerCase());
  const needsSignIn = other === 'api' ? !hasSession('api') : !hasSession('mock') && !demoAccount;

  const change = async (toDemo: boolean) => {
    const next: DataSource = toDemo ? 'mock' : 'api';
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

  const minsLeft = user?.exp ? Math.max(0, Math.round((user.exp * 1000 - now) / 60_000)) : null;
  const initial = (user?.name || user?.email || '?')[0].toUpperCase();

  return (
    <div className="profile">
      <Card title="Account" subtitle="Who is signed in" icon={UsersIcon} className="profile__card">
        <div className="profile__who">
          <span className="profile__avatar" aria-hidden>
            {initial}
          </span>
          <div className="profile__id">
            <strong>{user?.name || 'User'}</strong>
            <span>{user?.email}</span>
          </div>
          {user?.role && <span className="chip chip--static">{capitalize(user.role)}</span>}
        </div>
        <dl className="profile__facts">
          <div>
            <dt>Session ends</dt>
            <dd>
              {user?.exp ? (
                <>
                  {formatClockIn(user.exp * 1000, tz)}{' '}
                  <span className="muted">· {minsLeft! < 60 ? `in ${minsLeft} min` : `in ${Math.round(minsLeft! / 60)} h`}</span>
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
          <div>
            <dt>Signed in to</dt>
            <dd>{SOURCES[DATA_SOURCE].name}</dd>
          </div>
        </dl>
        <button type="button" className="btn btn--ghost btn--sm profile__signout" onClick={() => logout()}>
          Sign out
        </button>
      </Card>

      <Card
        title="Data source"
        subtitle="Where the dashboard's numbers come from"
        icon={RadioIcon}
        className="profile__card"
        info={{
          label: 'What is the data source?',
          content: (
            <>
              <strong>Live API</strong> is the real Kloudspot backend: real visits, a live feed, and history only as far back as the
              server keeps it. <strong>Demo data</strong> is generated in your browser, with weeks of realistic history, so every chart
              has something to show. Switching reloads the app; nothing else changes.
            </>
          ),
        }}
      >
        <div className="profile__source">
          <div className="profile__source-text">
            <p className="profile__source-name">
              Demo data
              <span className={`profile__pill ${usingDemo ? 'is-demo' : 'is-live'}`}>{usingDemo ? 'On' : 'Off'}</span>
            </p>
            <p className="muted">{SOURCES.mock.about}</p>
          </div>
          <div className="profile__switch">
            {switching ? <span className="spinner spinner--sm" aria-hidden /> : null}
            <Switch checked={usingDemo} onChange={change} label={usingDemo ? 'On' : 'Off'} />
          </div>
        </div>

        <div className="profile__now">
          <span className={`profile__dot ${usingDemo ? 'is-demo' : 'is-live'}`} aria-hidden />
          <div>
            <p>
              Using <strong>{SOURCES[DATA_SOURCE].name}</strong>
              <span className="muted"> · {usingDemo ? 'generated in this browser' : API_BASE_URL.replace(/^https?:\/\//, '')}</span>
            </p>
          </div>
        </div>

        <p className="profile__note" role="status">
          {switching
            ? 'Switching…'
            : `Switching reloads the app. ${
                needsSignIn
                  ? `You'll be asked to sign in to the ${SOURCES[other].name.toLowerCase()}${other === 'mock' ? ' (test@test.com / 1234567890)' : ''}.`
                  : `You stay signed in, so it's instant.`
              }`}
        </p>
        {error && (
          <p className="profile__note profile__note--error" role="alert">
            {error}
          </p>
        )}
        {DATA_SOURCE !== DEFAULT_DATA_SOURCE && !switching && (
          <button type="button" className="link-btn profile__reset" onClick={() => change(DEFAULT_DATA_SOURCE === 'mock')}>
            Reset to this build's default ({SOURCES[DEFAULT_DATA_SOURCE].name})
          </button>
        )}
      </Card>

      <SavedDataSettings />

      <AlertSettings />
    </div>
  );
}

/** "Show saved data first": the browser keeps the last results, so a refresh
    shows them at once while the latest load behind them. */
function SavedDataSettings() {
  useSavedDataVersion(); // re-read below when the setting or the store changes
  const now = useNow(30_000);
  const on = savedDataEnabled();
  const { count, bytes, oldest } = savedDataInfo();
  const size = bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  const age = oldest ? Math.round((now - oldest) / 60_000) : null;

  return (
    <Card
      title="Faster reloads"
      subtitle="Show saved data while the latest loads"
      icon={ClockIcon}
      className="profile__card"
      info={{
        label: 'How do faster reloads work?',
        content: (
          <>
            The live API can take a minute or more to answer. With this on, this browser keeps the last numbers it loaded, so a refresh
            shows them at once and swaps in the latest as they arrive; an <strong>Updating</strong> pill in the header shows while that
            happens. Saved data stays only in this browser, is kept for a day, and is deleted when you sign out or turn this off.
          </>
        ),
      }}
    >
      <div className="profile__source">
        <div className="profile__source-text">
          <p className="profile__source-name">
            Show saved data first
            <span className={`profile__pill ${on ? 'is-demo' : 'is-off'}`}>{on ? 'On' : 'Off'}</span>
          </p>
          <p className="muted">
            {on
              ? 'A refresh shows the last numbers this browser loaded right away, then updates them. Turn off to always wait for the latest.'
              : 'Every refresh waits for the server before showing anything. Turn on to see the last numbers right away.'}
          </p>
        </div>
        <div className="profile__switch">
          <Switch checked={on} onChange={setSavedDataEnabled} label={on ? 'On' : 'Off'} />
        </div>
      </div>

      {on && (
        <div className="profile__now">
          <span className={`profile__dot ${count ? 'is-live' : 'is-off'}`} aria-hidden />
          <div className="profile__saved">
            <p>
              {count ? (
                <>
                  <strong>{count}</strong> saved {count === 1 ? 'result' : 'results'}
                  <span className="muted">
                    {' '}
                    · {size}
                    {age != null && ` · oldest ${age < 1 ? 'just now' : age < 60 ? `${age} min ago` : `${Math.round(age / 60)} h ago`}`}
                  </span>
                </>
              ) : (
                <span className="muted">Nothing saved yet: open a page and its numbers are kept for next time.</span>
              )}
            </p>
            {count > 0 && (
              <button type="button" className="link-btn" onClick={clearSavedData}>
                Clear saved data
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
