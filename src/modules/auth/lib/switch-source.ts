import { DATA_SOURCE, switchDataSource, type DataSource } from '@/core/config';
import { MOCK_PASSWORD, MOCK_USERS, mockApi } from '@/core/mock/mock-api';
import { hasSession, SIGNIN_REASON_KEY, tokenKey } from '../context/AuthContext';

const NAMES: Record<DataSource, string> = { api: 'live API', mock: 'demo data' };

/**
 * Moves the app to the other data source, keeping the user signed in where it
 * can: the demo data's own accounts (the test account among them) get a demo
 * session on the spot, so switching to the demo needs no login. Otherwise the
 * login page says why it is asking. The app reloads onto the new source.
 */
export async function switchSource(next: DataSource, email?: string | null): Promise<void> {
  if (next === DATA_SOURCE) return;
  const demoAccount = MOCK_USERS.find((u) => u.email === email?.toLowerCase());
  if (next === 'mock' && !hasSession('mock') && demoAccount) {
    const { token } = await mockApi.login(demoAccount.email, MOCK_PASSWORD);
    localStorage.setItem(tokenKey('mock'), token);
  }
  if (!hasSession(next)) sessionStorage.setItem(SIGNIN_REASON_KEY, `Sign in to use the ${NAMES[next]}.`);
  switchDataSource(next);
}
