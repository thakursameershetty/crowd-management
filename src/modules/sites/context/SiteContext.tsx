import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { sitesApi } from '../services/sites-api';
import type { Site } from '@/contracts';
import { useAsync } from '@/shared/hooks/useAsync';
import { todayIn } from '@/shared/lib/time';

const SITE_KEY = 'cms.siteId';

interface SiteContextValue {
  sites: Site[];
  site: Site | null;
  setSiteId: (id: string) => void;
  /** Selected day (YYYY-MM-DD) in the site's timezone. */
  date: string;
  setDate: (date: string) => void;
  today: string;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

const SiteContext = createContext<SiteContextValue | null>(null);

export function SiteProvider({ children }: { children: ReactNode }) {
  const { data, loading, error, reload } = useAsync((signal) => sitesApi.sites(signal), [], undefined, 'sites');
  const sites = useMemo(() => data ?? [], [data]);
  const [siteId, setSiteIdState] = useState<string | null>(() => localStorage.getItem(SITE_KEY));
  // null = follow "today" in the selected site's timezone.
  const [date, setDate] = useState<string | null>(null);

  const site = sites.find((s) => s.siteId === siteId) ?? sites[0] ?? null;
  const today = site ? todayIn(site.timezone) : todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);

  const setSiteId = (id: string) => {
    localStorage.setItem(SITE_KEY, id);
    setSiteIdState(id);
  };

  const value: SiteContextValue = {
    sites,
    site,
    setSiteId,
    date: date ?? today,
    setDate: (d: string) => setDate(d === today ? null : d),
    today,
    loading,
    error,
    reload,
  };
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>;
}

export function useSite() {
  const ctx = useContext(SiteContext);
  if (!ctx) throw new Error('useSite must be used inside <SiteProvider>');
  return ctx;
}
