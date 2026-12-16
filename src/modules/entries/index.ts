/**
 * Public API of the entries module. Other modules and the app shell import only
 * from `@/modules/entries`, never from files inside it.
 */
import { lazy } from 'react';

export const EntriesPage = lazy(() => import('./pages/EntriesPage').then((m) => ({ default: m.EntriesPage })));
export const PersonPage = lazy(() => import('./pages/PersonPage').then((m) => ({ default: m.PersonPage })));
