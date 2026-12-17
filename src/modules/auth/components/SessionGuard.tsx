import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '@/core/api';
import { LockIcon } from '@/shared/icons/animated';
import { useNow } from '@/shared/hooks/useNow';
import { useAuth } from '../context/AuthContext';

/** Warn this long before the session ends. */
const WARN_MS = 5 * 60_000;

const countdown = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Password prompt over the page: the same account signs in again and the session carries on. */
function RenewDialog({ expired, onDismiss }: { expired: boolean; onDismiss: () => void }) {
  const { user, renew, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    inputRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  // Escape only closes an early renewal; an ended session needs a sign-in (or sign-out)
  useEffect(() => {
    if (expired) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDismiss();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [expired, onDismiss]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) return setError('Enter your password.');
    setBusy(true);
    setError(null);
    try {
      await renew(password);
      onDismiss();
    } catch (err) {
      setError(
        err instanceof ApiError && (err.status === 401 || err.status === 400)
          ? 'That password is not right. Try again.'
          : err instanceof Error
            ? err.message
            : 'Could not sign in.',
      );
      setBusy(false);
      inputRef.current?.select();
    }
  };

  return createPortal(
    <>
      <div className="session__scrim" onClick={expired ? undefined : onDismiss} aria-hidden />
      <div className="session__dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId}>
        <span className="session__icon" aria-hidden>
          <LockIcon size={22} />
        </span>
        <h2 id={titleId}>{expired ? 'Your session has ended' : 'Stay signed in'}</h2>
        <p id={descId}>
          Sessions last about an hour. Enter your password to {expired ? 'pick up' : 'carry on'} where you left off. Your site, filters and live alerts
          are kept.
        </p>

        <form onSubmit={submit} className="session__form" noValidate>
          <div className="session__account">
            <span className="user__avatar" aria-hidden>{(user?.name || user?.email || '?')[0].toUpperCase()}</span>
            <span className="session__who">
              <strong>{user?.name || 'Signed-in user'}</strong>
              <small>{user?.email}</small>
            </span>
          </div>
          <label className="field">
            <span className="sr-only">Password</span>
            <span className="input-group">
              <input
                ref={inputRef}
                className={`input ${error ? 'input--invalid' : ''}`}
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!error}
                aria-describedby={error ? `${descId}-err` : undefined}
              />
              <button type="button" className="input-group__btn session__show" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? 'Hide' : 'Show'}
              </button>
            </span>
            {error && (
              <span id={`${descId}-err`} className="field__error" role="alert">
                {error}
              </span>
            )}
          </label>
          <div className="session__actions">
            <button type="button" className="btn btn--ghost" onClick={() => (expired ? logout() : onDismiss())}>
              {expired ? 'Sign out' : 'Not now'}
            </button>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Continue'}
            </button>
          </div>
        </form>
      </div>
    </>,
    document.body,
  );
}

/**
 * Keeps a session from ending abruptly. In its last five minutes a banner
 * counts down with "Stay signed in"; when it ends, a sign-in dialog covers
 * the page instead of sending the user to the login screen.
 */
export function SessionGuard() {
  const { expiresAt, expired } = useAuth();
  const now = useNow(1000);
  const [renewing, setRenewing] = useState(false);
  // "Later" hides the banner for this session (a new token brings it back next time)
  const [dismissedFor, setDismissedFor] = useState<number | null>(null);

  const left = expiresAt ? expiresAt - now : Infinity;
  const warn = !expired && !renewing && left <= WARN_MS && dismissedFor !== expiresAt;

  return (
    <>
      {warn && (
        <div className="session__toast" role="status">
          <span className="session__toast-icon" aria-hidden>
            <LockIcon size={18} />
          </span>
          <p>
            Your session ends in <strong className="tabular">{countdown(left)}</strong>
          </p>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => setRenewing(true)}>
            Stay signed in
          </button>
          <button type="button" className="session__later" onClick={() => setDismissedFor(expiresAt)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      {(expired || renewing) && <RenewDialog expired={expired} onDismiss={() => setRenewing(false)} />}
    </>
  );
}
