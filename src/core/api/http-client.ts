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

/** Called by AuthProvider; keeps the token out of every call site. */
export function setAuthToken(token: string | null) {
  authToken = token;
}

/** Registered by AuthProvider so any 401 signs the user out. */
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
    if (res.status === 401 && !opts.skipAuthHandling) onUnauthorized?.();
    const message =
      (data && (data.errorMessage || data.message)) ||
      (res.status >= 502 && res.status <= 504
        ? 'The server is taking too long to respond. Please retry.'
        : `Request failed (${res.status})`);
    throw new ApiError(res.status, message);
  }
  return data as T;
}
