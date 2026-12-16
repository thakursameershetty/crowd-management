import { backend } from '@/core/api';

/** The backend endpoints the sites module uses. Components call these, never `backend` directly. */
export const sitesApi = {
  sites: backend.sites,
  entries: backend.entries,
};
