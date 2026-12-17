import { Building2, Hotel, Plane, ShoppingBag, TrainFront, type LucideIcon } from 'lucide-react';

/* What kind of place a site is. The API doesn't say, so it is read from the
   site's name; anything unrecognised is a generic venue. Used for the site
   picker's icons and its "Shopping mall · Dubai, UAE" line. */

export type VenueKind = 'mall' | 'airport' | 'station' | 'resort' | 'venue';

const KINDS: { kind: VenueKind; test: RegExp; label: string; icon: LucideIcon }[] = [
  { kind: 'airport', test: /\bairport\b/i, label: 'Airport', icon: Plane },
  { kind: 'station', test: /\b(station|railway|metro|terminus)\b/i, label: 'Railway station', icon: TrainFront },
  { kind: 'mall', test: /\b(mall|market ?city|market|plaza|centre|center|galleria)\b/i, label: 'Shopping mall', icon: ShoppingBag },
  { kind: 'resort', test: /\b(sands|hotel|resort)\b/i, label: 'Resort', icon: Hotel },
];

export function venueOf(name: string): { kind: VenueKind; label: string; icon: LucideIcon } {
  return KINDS.find((k) => k.test.test(name)) ?? { kind: 'venue', label: 'Venue', icon: Building2 };
}
