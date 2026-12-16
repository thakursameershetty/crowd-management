import type { AlertEvent } from '@/contracts';
import { capitalize } from '@/shared/lib/format';

/** "entry", "zone-entry" → entering; anything else (exit, zone-exit…) → leaving. */
export const isEntryAction = (action: string) => /entry/i.test(action);
/** "zone-exit" → "Zone exit". */
export const actionLabel = (action: string) => capitalize(action.replace(/[-_]+/g, ' '));

/** Only alerts for the given site (alerts without a site are always kept). */
export const forSite = (alerts: AlertEvent[], siteId: string | undefined) =>
  siteId ? alerts.filter((a) => !a.siteId || a.siteId === siteId) : alerts;
