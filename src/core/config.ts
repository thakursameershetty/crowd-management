const DEFAULT_API = 'https://hiring-dev.internal.kloudspot.com';

export type DataSource = 'mock' | 'api';

/**
 * 'api' (default): the real Kloudspot backend.
 * 'mock': in-browser simulated data, deterministic, with weeks of history.
 * The build sets the default (VITE_DATA_SOURCE); the Profile page can switch
 * it per browser. It is read once at start-up, so a switch reloads the app.
 */
export const DEFAULT_DATA_SOURCE: DataSource = import.meta.env.VITE_DATA_SOURCE === 'mock' ? 'mock' : 'api';
const SOURCE_KEY = 'cms.dataSource';
function storedSource(): DataSource | null {
  try {
    const v = localStorage.getItem(SOURCE_KEY);
    return v === 'mock' || v === 'api' ? v : null;
  } catch {
    return null;
  }
}
export const DATA_SOURCE: DataSource = storedSource() ?? DEFAULT_DATA_SOURCE;
export const USE_MOCK = DATA_SOURCE === 'mock';

/** Saves the choice and reloads, so every request, cache and the socket start over on the new source. */
export function switchDataSource(next: DataSource) {
  try {
    if (next === DEFAULT_DATA_SOURCE) localStorage.removeItem(SOURCE_KEY);
    else localStorage.setItem(SOURCE_KEY, next);
  } catch {
    /* storage blocked: nothing to remember the choice in */
  }
  window.location.reload();
}

const trimSlash = (url: string) => url.replace(/\/+$/, '');

export const API_BASE_URL = trimSlash(import.meta.env.VITE_API_BASE_URL || DEFAULT_API);
export const SOCKET_URL = trimSlash(import.meta.env.VITE_SOCKET_URL || API_BASE_URL);

/** Abort API requests after this long (the staging backend can be very slow). */
export const REQUEST_TIMEOUT_MS = 60_000;

/** How far back to look for the most recent day with data. */
export const LATEST_DATA_LOOKBACK_DAYS = 90;

/** Max number of real-time alerts kept in memory. */
export const MAX_ALERTS = 500;
