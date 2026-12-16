/**
 * Public API of the dashboard module. Other modules and the app shell import only
 * from `@/modules/dashboard`, never from files inside it.
 */
import { lazy } from 'react';

export const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
