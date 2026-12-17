/**
 * Public API of the realtime module. Other modules and the app shell import only
 * from `@/modules/realtime`, never from files inside it.
 */
import { lazy } from 'react';

export { SocketProvider, useRealtime, liveOccupancyFor, flowFor } from './context/SocketContext';
export { AlertsPanel } from './components/AlertsPanel';
export { AlertSettings } from './components/AlertSettings';
export { useAlertPrefs } from './lib/alert-prefs';
export { actionIcon, isEntryAction } from './lib/alerts';

// Route pages are lazy so each one is its own chunk.
export const AlertsPage = lazy(() => import('./pages/AlertsPage').then((m) => ({ default: m.AlertsPage })));
