/**
 * Public API of the auth module. Other modules and the app shell import only
 * from `@/modules/auth`, never from files inside it.
 */
import { lazy } from 'react';

export { AuthProvider, useAuth, hasSession, tokenKey, SIGNIN_REASON_KEY } from './context/AuthContext';
export { ProtectedRoute } from './components/ProtectedRoute';
export { SessionGuard } from './components/SessionGuard';
export { switchSource } from './lib/switch-source';

// Route pages are lazy so each one is its own chunk.
export const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
