import type { AlertEvent } from '@/contracts';
import { capitalize } from '@/shared/lib/format';

/** "entry", "zone-entry" → entering; anything else (exit, zone-exit…) → leaving. */
export const isEntryAction = (action: string) => /entry/i.test(action);
/** "zone-exit" → "Zone exit"; a crowding warning reads "Filling up". */
export const actionLabel = (action: string) => (action === 'crowding' ? 'Filling up' : capitalize(action.replace(/[-_]+/g, ' ')));
/** A small glyph per alert type, for filter chips. */
export const actionGlyph = (action: string) => (action === 'crowding' ? '▲' : isEntryAction(action) ? '↙' : '↗');

/** Only alerts for the given site (alerts without a site are always kept). */
export const forSite = (alerts: AlertEvent[], siteId: string | undefined) =>
  siteId ? alerts.filter((a) => !a.siteId || a.siteId === siteId) : alerts;
