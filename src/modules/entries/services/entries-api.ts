import { backend } from '@/core/api';

/** The backend endpoints the entries module uses. Components call these, never `backend` directly. */
export const entriesApi = {
  entries: backend.entries,
  footfall: backend.footfall,
  dwell: backend.dwell,
  occupancy: backend.occupancy,
};
