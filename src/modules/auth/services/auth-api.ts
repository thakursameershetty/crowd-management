import { backend } from '@/core/api';

/** The backend endpoints the auth module uses. Components call these, never `backend` directly. */
export const authApi = {
  login: backend.login,
};
