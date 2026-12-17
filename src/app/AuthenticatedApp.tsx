import { MotionConfig } from 'motion/react';
import { Layout } from './layout/Layout';
import { SessionGuard, useAuth } from '@/modules/auth';
import { DATA_SOURCE } from '@/core/config';
import { setAsyncCacheScope } from '@/shared/hooks/useAsync';
import { SiteProvider } from '@/modules/sites';
import { SocketProvider } from '@/modules/realtime';

/**
 * Everything that needs a signed-in user: site + live-feed providers and the
 * app shell. Loaded on demand (see App.tsx), so the first download is just
 * the router, auth and the page you land on.
 */
export default function AuthenticatedApp() {
  const { user } = useAuth();
  // last results are remembered per account and data source, so a refresh starts
  // from them; set before any child asks for data (idempotent, so fine in render)
  setAsyncCacheScope(user?.email ? `${DATA_SOURCE}:${user.email}` : null);
  return (
    // Animated icons honour the OS "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      <SiteProvider>
        <SocketProvider>
          <Layout />
          {/* session countdown and in-place sign-in when it ends */}
          <SessionGuard />
        </SocketProvider>
      </SiteProvider>
    </MotionConfig>
  );
}
