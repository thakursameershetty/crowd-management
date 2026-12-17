import type { AlertEvent } from '@/contracts';
import { LogIn, LogOut, SquareArrowDownLeft, SquareArrowUpRight, Users, type LucideIcon } from 'lucide-react';
import { capitalize } from '@/shared/lib/format';

/** "entry", "zone-entry" → entering; anything else (exit, zone-exit…) → leaving. */
export const isEntryAction = (action: string) => /entry/i.test(action);
/** "zone-exit" → "Zone exit"; a crowding warning reads "Filling up". */
export const actionLabel = (action: string) => (action === 'crowding' ? 'Filling up' : capitalize(action.replace(/[-_]+/g, ' ')));
/** One icon per alert type, for rows and filter chips alike: the venue's door
    for entering and leaving the venue, an arrow into / out of a square for a
    zone (the same ↙ / ↗ as the In and Out counts), people for a zone filling up. */
export function actionIcon(action: string): LucideIcon {
  if (action === 'crowding') return Users;
  const zone = /zone/i.test(action);
  if (isEntryAction(action)) return zone ? SquareArrowDownLeft : LogIn;
  return zone ? SquareArrowUpRight : LogOut;
}

/** Only alerts for the given site (alerts without a site are always kept). */
export const forSite = (alerts: AlertEvent[], siteId: string | undefined) =>
  siteId ? alerts.filter((a) => !a.siteId || a.siteId === siteId) : alerts;
