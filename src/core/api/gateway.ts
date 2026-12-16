import { USE_MOCK } from '@/core/config';
import { mockApi } from '@/core/mock/mock-api';
import { request } from './http-client';
import type {
  DemographicsResponse,
  DwellResponse,
  EntriesQuery,
  EntriesResponse,
  FootfallResponse,
  OccupancyResponse,
  RangeQuery,
  Site,
} from '@/contracts';

/** The real Kloudspot backend. */
export const realApi = {
  login: (email: string, password: string) =>
    request<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      skipAuthHandling: true,
    }),

  sites: (signal?: AbortSignal) => request<Site[]>('/api/sites', { signal }),

  footfall: (q: RangeQuery, signal?: AbortSignal) =>
    request<FootfallResponse>('/api/analytics/footfall', { method: 'POST', body: q, signal }),

  dwell: (q: RangeQuery, signal?: AbortSignal) =>
    request<DwellResponse>('/api/analytics/dwell', { method: 'POST', body: q, signal }),

  occupancy: (q: RangeQuery, signal?: AbortSignal) =>
    request<OccupancyResponse>('/api/analytics/occupancy', { method: 'POST', body: q, signal }),

  demographics: (q: RangeQuery, signal?: AbortSignal) =>
    request<DemographicsResponse>('/api/analytics/demographics', {
      method: 'POST',
      body: q,
      signal,
    }),

  entries: (q: EntriesQuery, signal?: AbortSignal) =>
    request<EntriesResponse>('/api/analytics/entry-exit', { method: 'POST', body: q, signal }),
};

/** The backend contract: the real API and the in-browser mock both implement it. */
export type BackendApi = typeof realApi;

/** What the app uses: the real API, or the simulation when the data source is 'mock'. */
export const backend: BackendApi = USE_MOCK ? mockApi : realApi;
