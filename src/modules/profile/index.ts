/**
 * Public API of the profile module. Other modules and the app shell import only
 * from `@/modules/profile`, never from files inside it.
 */
import { lazy } from 'react';

export const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
