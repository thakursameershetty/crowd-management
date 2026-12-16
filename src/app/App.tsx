import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, LoginPage, ProtectedRoute } from '@/modules/auth';
import { DashboardPage } from '@/modules/dashboard';
import { EntriesPage, PersonPage } from '@/modules/entries';
import { ProfilePage } from '@/modules/profile';
import { AlertsPage } from '@/modules/realtime';
import { DashboardSkeleton, EntriesSkeleton } from '@/shared/ui/PageSkeleton';
import { Spinner } from '@/shared/ui/StateViews';

// Route-level code splitting: every page is exported lazily by its module
// (see modules/*/index.ts), so the chart library only loads after login.

/** Providers + shell for signed-in users, loaded on demand. */
const AuthenticatedApp = lazy(() => import('./AuthenticatedApp'));

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Suspense fallback={null}><LoginPage /></Suspense>} />
          <Route element={<ProtectedRoute />}>
            <Route element={<Suspense fallback={<Spinner />}><AuthenticatedApp /></Suspense>}>
              <Route path="/dashboard" element={<Suspense fallback={<DashboardSkeleton />}><DashboardPage /></Suspense>} />
              <Route path="/entries" element={<Suspense fallback={<EntriesSkeleton />}><EntriesPage /></Suspense>} />
              <Route path="/entries/person/:personId" element={<Suspense fallback={null}><PersonPage /></Suspense>} />
              <Route path="/alerts" element={<Suspense fallback={null}><AlertsPage /></Suspense>} />
              <Route path="/profile" element={<Suspense fallback={null}><ProfilePage /></Suspense>} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
