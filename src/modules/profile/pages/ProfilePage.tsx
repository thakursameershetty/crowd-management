import { useState } from 'react';
import { hasSession, SIGNIN_REASON_KEY, tokenKey, useAuth } from '@/modules/auth';
import { Card } from '@/shared/ui/Card';
import { RadioIcon, UsersIcon } from '@/shared/icons/animated';
import { Switch } from '@/shared/ui/Switch';
import { API_BASE_URL, DATA_SOURCE, DEFAULT_DATA_SOURCE, switchDataSource, type DataSource } from '@/core/config';
import { MOCK_PASSWORD, MOCK_USERS, mockApi } from '@/core/mock/mock-api';
import { capitalize } from '@/shared/lib/format';
import { AlertSettings } from '@/modules/realtime';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';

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
      if (next === 'mock' && !hasSession('mock') && demoAccount) {
        const { token } = await mockApi.login(demoAccount.email, MOCK_PASSWORD);
        localStorage.setItem(tokenKey('mock'), token);
      }
      if (!hasSession(next)) sessionStorage.setItem(SIGNIN_REASON_KEY, `Sign in to use the ${SOURCES[next].name.toLowerCase()}.`);
      switchDataSource(next);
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

      <AlertSettings />
    </div>
  );
}
