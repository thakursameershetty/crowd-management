import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setAuthToken, setUnauthorizedHandler } from '@/core/api';
import { authApi } from '../services/auth-api';
import type { AuthUser } from '@/contracts';
import { DATA_SOURCE, type DataSource } from '@/core/config';

/* One session per data source: a demo token means nothing to the live API (and
   back), and keeping both lets the Profile switch move between them freely. */
export const tokenKey = (source: DataSource) => `cms.token.${source}`;
const STORAGE_KEY = tokenKey(DATA_SOURCE);
/** Shown on the login page after a switch to a source with no session yet. */
export const SIGNIN_REASON_KEY = 'cms.signinReason';

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  /** Why the user was last signed out (e.g. session expired), shown on login. */
  signOutReason: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: (reason?: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function decode(token: string): AuthUser | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload));
    return { email: claims.email, name: claims.name, role: claims.role, exp: claims.exp };
  } catch {
    return null;
  }
}

function isValid(user: AuthUser | null): user is AuthUser {
  return Boolean(user && (!user.exp || user.exp * 1000 > Date.now()));
}

/** Is there a live session for `source` in this browser? */
export function hasSession(source: DataSource): boolean {
  try {
    const t = localStorage.getItem(tokenKey(source));
    return !!t && isValid(decode(t));
  } catch {
    return false;
  }
}

function readStoredToken(): string | null {
  localStorage.removeItem('cms.token'); // the old single-session key
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && isValid(decode(stored))) return stored;
  localStorage.removeItem(STORAGE_KEY);
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => {
    const t = readStoredToken();
    setAuthToken(t); // set synchronously so first requests are authorised
    return t;
  });
  const [signOutReason, setSignOutReason] = useState<string | null>(() => {
    const r = sessionStorage.getItem(SIGNIN_REASON_KEY);
    sessionStorage.removeItem(SIGNIN_REASON_KEY);
    return r;
  });
  const user = useMemo(() => (token ? decode(token) : null), [token]);

  const logout = useCallback((reason?: string) => {
    // a sign-out ends every session (live and demo); an expired session only its own
    if (reason) localStorage.removeItem(STORAGE_KEY);
    else (['api', 'mock'] as const).forEach((src) => localStorage.removeItem(tokenKey(src)));
    setAuthToken(null);
    setToken(null);
    setSignOutReason(reason ?? null);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { token: newToken } = await authApi.login(email, password);
    if (!isValid(decode(newToken))) throw new Error('Received an invalid session token.');
    localStorage.setItem(STORAGE_KEY, newToken);
    setAuthToken(newToken);
    setSignOutReason(null);
    setToken(newToken);
  }, []);

  // Any 401 from the API signs the user out.
  useEffect(() => {
    setUnauthorizedHandler(() => logout('Your session has expired. Please sign in again.'));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Proactively sign out when the JWT expires (tokens last ~1h).
  useEffect(() => {
    if (!user?.exp) return;
    const ms = user.exp * 1000 - Date.now();
    const id = window.setTimeout(
      () => logout('Your session has expired. Please sign in again.'),
      Math.max(ms, 0),
    );
    return () => window.clearTimeout(id);
  }, [user, logout]);

  const value = useMemo(
    () => ({ token, user, signOutReason, login, logout }),
    [token, user, signOutReason, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
