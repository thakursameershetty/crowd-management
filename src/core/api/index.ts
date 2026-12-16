/**
 * Public surface of the API layer. Modules import from `@/core/api`; only
 * module `services/` files may use `backend` (enforced by the lint rules).
 */
export { ApiError, setAuthToken, setUnauthorizedHandler } from './http-client';
export { backend, type BackendApi } from './gateway';
