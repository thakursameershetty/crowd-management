/* "Filling up" detection from live occupancy. The brief's alerts exist to
   highlight areas that may need an operator's attention; a zone whose
   headcount climbs fast is one, and nothing else in the feed says so. */

/** Look back this far for the zone's low point. */
const WINDOW_MS = 10 * 60_000;
/** After a warning, stay quiet about the same zone for this long. */
const COOLDOWN_MS = 15 * 60_000;
/** A rise must be at least this many people... */
const MIN_RISE = 10;
/** ...and at least this ratio over the low point (so a big zone's normal drift doesn't count). */
const MIN_RATIO = 1.3;

export interface Crowding {
  /** The zone's low point in the window, and its count now. */
  from: number;
  to: number;
  /** Minutes from the low point to now. */
  minutes: number;
}

/** Feed it every zone count; it answers when a zone has filled up fast, at most once per cooldown. */
export function createCrowdingDetector() {
  const history = new Map<string, { at: number; count: number }[]>();
  const lastWarned = new Map<string, number>();
  return (key: string, count: number, at: number): Crowding | null => {
    const samples = (history.get(key) ?? []).filter((s) => s.at >= at - WINDOW_MS);
    samples.push({ at, count });
    history.set(key, samples);
    const low = samples.reduce((m, s) => (s.count < m.count ? s : m), samples[0]);
    const rising = count - low.count >= MIN_RISE && count >= low.count * MIN_RATIO;
    if (!rising || at - (lastWarned.get(key) ?? -Infinity) < COOLDOWN_MS) return null;
    lastWarned.set(key, at);
    history.set(key, [{ at, count }]); // the next warning measures from here
    return { from: low.count, to: count, minutes: Math.max(1, Math.round((at - low.at) / 60_000)) };
  };
}
