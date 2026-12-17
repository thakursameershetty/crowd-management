import { API_BASE_URL, REQUEST_TIMEOUT_MS } from '@/core/config';

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

/* While an expired session is being renewed (the user signs in again over the
   page they were on), requests wait here instead of failing, then go out with
   the new token. Nothing on screen errors, and no filter or view is lost. */
let renewal: { promise: Promise<void>; resolve: () => void } | null = null;

/** Hold every request until a new token arrives (called when the session expires). */
export function holdRequests() {
  if (renewal) return;
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  renewal = { promise, resolve };
}

/** Waits for the renewal, or rejects if the caller aborts first (e.g. the page unmounts). */
function untilRenewed(signal?: AbortSignal): Promise<void> {
  const pending = renewal;
  if (!pending) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => reject(signal!.reason);
    signal?.addEventListener('abort', onAbort, { once: true });
    void pending.promise.then(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    });
  });
}

/** Called by AuthProvider; keeps the token out of every call site. A new token releases held requests. */
export function setAuthToken(token: string | null) {
  authToken = token;
  if (token && renewal) {
    renewal.resolve();
    renewal = null;
  }
}

/** Registered by AuthProvider: a 401 means the session has ended. */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
  /** Login must not trigger the global sign-out on 401. */
  skipAuthHandling?: boolean;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (renewal && !opts.skipAuthHandling) await untilRenewed(opts.signal);
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  // Give up after REQUEST_TIMEOUT_MS so the UI never spins forever on a slow backend.
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal,
    });
  } catch (err) {
    if (timeout.aborted && !opts.signal?.aborted) {
      throw new ApiError(0, 'The server is taking too long to respond. Please retry.');
    }
    if (opts.signal?.aborted) throw err;
    throw new ApiError(0, 'Network error: unable to reach the server.');
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // the session has ended: 401, or 403 "Invalid or expired token" (what this API
    // sends for an expired token; a 403 about anything else is a real error)
    const sessionEnded = res.status === 401 || (res.status === 403 && /token/i.test(String(data?.message ?? data?.errorMessage ?? '')));
    if (sessionEnded && !opts.skipAuthHandling) {
      // the session ended: ask for a new sign-in, then send this request again
      holdRequests();
      onUnauthorized?.();
      await untilRenewed(opts.signal);
      return request<T>(path, opts);
    }
    const message =
      (data && (data.errorMessage || data.message)) ||
      (res.status >= 502 && res.status <= 504
        ? 'The server is taking too long to respond. Please retry.'
        : `Request failed (${res.status})`);
    throw new ApiError(res.status, message);
  }
  return data as T;
}
