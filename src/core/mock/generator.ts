import { addDays, todayIn, zonedMidnight } from '@/shared/lib/time';
import { createRng, fakeUuid, normal, pick, pickWeighted } from './random';
import {
  FEMALE_NAMES,
  LAST_NAMES,
  MALE_NAMES,
  ZONE_DWELL_FACTOR,
  ZONE_WEIGHTS,
  type MockSite,
} from './sites';

/* Each site has a pool of regulars with fixed ids, names and genders, and every
   visit is one of them: so people come back (about three visits a week) and a
   person's visit history means something, as it does with the real feed. */
const POOL_SIZE = 20_000;
const people = new Map<string, { personId: string; personName: string; gender: 'male' | 'female' }>();
function personOf(site: { siteId: string }, idx: number, maleShare: number) {
  const key = `${site.siteId}|${idx}`;
  let p = people.get(key);
  if (!p) {
    const rng = createRng(`${key}|person`);
    const gender = rng() < maleShare ? 'male' : 'female';
    const first = pick(rng, gender === 'male' ? MALE_NAMES : FEMALE_NAMES);
    p = { personId: fakeUuid(rng), personName: `${first} ${pick(rng, LAST_NAMES)}`, gender };
    people.set(key, p);
  }
  return p;
}

/**
 * Simulates every visit for a site on a given local day. All mock endpoints
 * derive their numbers from these visits, so footfall, dwell, occupancy,
 * demographics and the entries table always agree with one another.
 *
 * A visit's exit may be in the future: the "now" cut-off is applied at
 * query time, so today's data grows naturally as the clock moves.
 */

export interface Visit {
  personId: string;
  personName: string;
  gender: 'male' | 'female';
  zoneIdx: number; // index into site.zones (0 = high, 1 = medium, 2 = low)
  entryUtc: number;
  exitUtc: number; // planned exit; may be later than "now"
}

export interface DayData {
  date: string;
  startUtc: number;
  endUtc: number;
  visits: Visit[]; // sorted by entryUtc ascending
}

const HOUR = 3_600_000;
const MIN_DWELL_MIN = 2;
const MAX_DWELL_MIN = 360;

/** Planned visits per local hour. Cheap: no visit objects are created. */
export function hourlyCounts(site: MockSite, date: string): number[] {
  const rng = createRng(`${site.siteId}|${date}|counts`);
  const { dailyVisits, weekendFactor, hourly } = site.profile;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const isWeekend = weekday === 0 || weekday === 6;
  const dayLevel = dailyVisits * (isWeekend ? weekendFactor : 1) * (0.88 + rng() * 0.24);
  const weightSum = hourly.reduce((s, w) => s + w, 0);
  return hourly.map((w) => Math.max(0, Math.round((dayLevel * w * (0.85 + rng() * 0.3)) / weightSum)));
}

export const dayTotal = (site: MockSite, date: string) => hourlyCounts(site, date).reduce((s, n) => s + n, 0);

// Small LRU cache: generating a busy day creates ~20k objects.
const cache = new Map<string, DayData>();
const CACHE_LIMIT = 16;

export function generateDay(site: MockSite, date: string): DayData {
  const key = `${site.siteId}|${date}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }

  const startUtc = zonedMidnight(date, site.timezone);
  const endUtc = zonedMidnight(addDays(date, 1), site.timezone);
  const rng = createRng(`${site.siteId}|${date}|visits`);
  const { medianDwellMin, maleShare } = site.profile;
  const visits: Visit[] = [];

  hourlyCounts(site, date).forEach((count, hour) => {
    for (let i = 0; i < count; i++) {
      // a regular from the site's pool: the same people come back over the days
      const person = personOf(site, Math.floor(rng() * POOL_SIZE), maleShare);
      const zoneIdx = pickWeighted(rng, ZONE_WEIGHTS);
      const entryUtc = Math.min(startUtc + hour * HOUR + Math.floor(rng() * HOUR), endUtc - 1000);
      // Log-normal dwell: most visits near the median, a long tail of long stays.
      const dwellMin = Math.min(
        MAX_DWELL_MIN,
        Math.max(MIN_DWELL_MIN, medianDwellMin * ZONE_DWELL_FACTOR[zoneIdx] * Math.exp(0.55 * normal(rng))),
      );
      visits.push({
        personId: person.personId,
        personName: person.personName,
        gender: person.gender,
        zoneIdx,
        entryUtc,
        exitUtc: entryUtc + Math.round(dwellMin * 60_000),
      });
    }
  });

  visits.sort((a, b) => a.entryUtc - b.entryUtc);
  const day = { date, startUtc, endUtc, visits };
  cache.set(key, day);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  return day;
}

/** Local dates (YYYY-MM-DD) touched by [fromUtc, toUtc], oldest first. */
export function datesInRange(site: MockSite, fromUtc: number, toUtc: number): string[] {
  const first = todayIn(site.timezone, fromUtc);
  const last = todayIn(site.timezone, Math.max(fromUtc, toUtc - 1));
  const dates: string[] = [];
  for (let d = first; d <= last && dates.length < 400; d = addDays(d, 1)) dates.push(d);
  return dates;
}

/**
 * Visits that could be inside the venue during [fromUtc, toUtc]: those that
 * started in the window plus the previous day's (late visitors still inside).
 */
export function visitsOverlapping(site: MockSite, fromUtc: number, toUtc: number): Visit[] {
  const dates = datesInRange(site, fromUtc, toUtc);
  const all = [addDays(dates[0], -1), ...dates].flatMap((d) => generateDay(site, d).visits);
  return all.filter((v) => v.entryUtc < toUtc && v.exitUtc > fromUtc);
}
