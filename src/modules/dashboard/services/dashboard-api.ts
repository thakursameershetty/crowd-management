import { backend } from '@/core/api';

/** The backend endpoints the dashboard module uses. Components call these, never `backend` directly. */
export const dashboardApi = {
  footfall: backend.footfall,
  dwell: backend.dwell,
  occupancy: backend.occupancy,
  demographics: backend.demographics,
  entries: backend.entries,
};
