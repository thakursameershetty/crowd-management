import { MotionConfig } from 'motion/react';
import { Layout } from './layout/Layout';
import { SiteProvider } from '@/modules/sites';
import { SocketProvider } from '@/modules/realtime';

/**
 * Everything that needs a signed-in user: site + live-feed providers and the
 * app shell. Loaded on demand (see App.tsx), so the first download is just
 * the router, auth and the page you land on.
 */
export default function AuthenticatedApp() {
  return (
    // Animated icons honour the OS "reduce motion" setting.
    <MotionConfig reducedMotion="user">
      <SiteProvider>
        <SocketProvider>
          <Layout />
        </SocketProvider>
      </SiteProvider>
    </MotionConfig>
  );
}
