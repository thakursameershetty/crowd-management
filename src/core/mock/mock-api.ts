import { ApiError } from '@/core/api/http-client';
import type {
  DemographicsResponse,
  DwellResponse,
  EntriesQuery,
  EntriesResponse,
  EntryRecord,
  FootfallResponse,
  OccupancyResponse,
  RangeQuery,
  Site,
} from '@/contracts';
import { todayIn, zonedMidnight } from '@/shared/lib/time';
import { dayTotal, datesInRange, generateDay, visitsOverlapping, type Visit } from './generator';
import { findMockSite, MOCK_SITES, type MockSite } from './sites';

/*
 * Drop-in replacement for the real API (same function signatures and response
 * shapes as src/api/endpoints.ts), backed by the simulation in generator.ts.
 */

const HOUR = 3_600_000;
const MINUTE = 60_000;

export const MOCK_USERS = [
  { email: 'test@test.com', name: 'Test Account', role: 'user' },
  { email: 'dummy@example.com', name: 'Dummy User', role: 'user' },
];
export const MOCK_PASSWORD = '1234567890';

/** Simulated network latency so loading states are still visible. */
function delay(signal?: AbortSignal, min = 150, max = 550): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const id = setTimeout(resolve, min + Math.random() * (max - min));
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

function requireSite(siteId: string): MockSite {
  const site = findMockSite(siteId);
  if (!site) throw new ApiError(404, 'Site not found');
  return site;
}

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

// "dd/MM/yyyy HH:mm:ss" in the site's timezone, like the real API.
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatLocal(utc: number, tz: string): string {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hourCycle: 'h23',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f.format(new Date(utc)).replace(',', '');
}

/** Fake, unsigned JWT with the same claims as the real one. */
function makeToken(user: (typeof MOCK_USERS)[number]): string {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const iat = Math.floor(Date.now() / 1000);
  return [
    b64({ alg: 'none', typ: 'JWT' }),
    b64({ sub: user.email, email: user.email, name: user.name, role: user.role, iat, exp: iat + 8 * 3600 }),
    'mock',
  ].join('.');
}

/** Entry count in [fromUtc, min(toUtc, now)], without generating untouched full days. */
function countEntriesPerDay(site: MockSite, fromUtc: number, toUtc: number) {
  const cut = Math.min(toUtc, Date.now());
  return datesInRange(site, fromUtc, cut).map((date) => {
    const start = zonedMidnight(date, site.timezone);
    const end = start + 24 * HOUR;
    const whole = start >= fromUtc && end <= cut;
    const count = whole
      ? dayTotal(site, date)
      : generateDay(site, date).visits.filter((v) => v.entryUtc >= fromUtc && v.entryUtc <= cut).length;
    return { date, count };
  });
}

/** Hour buckets aligned to the site's local hours, up to "now". */
function hourBuckets(site: MockSite, fromUtc: number, toUtc: number) {
  const dayStart = zonedMidnight(todayIn(site.timezone, fromUtc), site.timezone);
  const first = dayStart + Math.floor((fromUtc - dayStart) / HOUR) * HOUR;
  const last = Math.min(toUtc, Date.now());
  const buckets: { start: number; end: number }[] = [];
  for (let t = first; t < last; t += HOUR) buckets.push({ start: t, end: Math.min(t + HOUR, last) });
  return buckets;
}

/**
 * Average number of people inside per hour bucket, split by gender.
 * Minute-resolution sweep: +1 at entry, -1 at exit.
 */
function occupancyByHour(site: MockSite, fromUtc: number, toUtc: number) {
  const buckets = hourBuckets(site, fromUtc, toUtc);
  if (!buckets.length) return [];
  const start = buckets[0].start;
  const end = buckets[buckets.length - 1].end;
  const minutes = Math.ceil((end - start) / MINUTE);
  const male = new Float64Array(minutes + 1);
  const female = new Float64Array(minutes + 1);
  const now = Date.now();

  for (const v of visitsOverlapping(site, start, end)) {
    const s = Math.max(0, Math.floor((v.entryUtc - start) / MINUTE));
    // Still inside (or leaving after the range) → counted until the very end.
    const e = v.exitUtc >= Math.min(end, now) ? minutes : Math.min(minutes, Math.floor((v.exitUtc - start) / MINUTE));
    if (e <= s) continue;
    const arr = v.gender === 'male' ? male : female;
    arr[s] += 1;
    arr[e] -= 1;
  }
  for (let i = 1; i <= minutes; i++) {
    male[i] += male[i - 1];
    female[i] += female[i - 1];
  }

  return buckets.map((b) => {
    const s = Math.floor((b.start - start) / MINUTE);
    const e = Math.max(s + 1, Math.ceil((b.end - start) / MINUTE));
    let m = 0;
    let f = 0;
    for (let i = s; i < e; i++) {
      m += male[i];
      f += female[i];
    }
    const n = e - s;
    return { utc: b.start, local: formatLocal(b.start, site.timezone), male: m / n, female: f / n };
  });
}

function toRecord(site: MockSite, v: Visit, now: number): EntryRecord {
  const exited = v.exitUtc <= now;
  const zone = site.zones[v.zoneIdx];
  return {
    personId: v.personId,
    personName: v.personName,
    gender: v.gender,
    zoneId: zone.zoneId,
    zoneName: zone.name,
    severity: zone.securityLevel,
    entryUtc: v.entryUtc,
    entryLocal: formatLocal(v.entryUtc, site.timezone),
    exitUtc: exited ? v.exitUtc : null,
    exitLocal: exited ? formatLocal(v.exitUtc, site.timezone) : null,
    dwellMinutes: exited ? round((v.exitUtc - v.entryUtc) / MINUTE, 2) : null,
  };
}

export const mockApi = {
  async login(email: string, password: string) {
    await delay();
    const user = MOCK_USERS.find((u) => u.email === email.trim().toLowerCase());
    if (!user || password !== MOCK_PASSWORD) throw new ApiError(401, 'Invalid credentials');
    return { token: makeToken(user) };
  },

  async sites(signal?: AbortSignal): Promise<Site[]> {
    await delay(signal);
    return MOCK_SITES.map(({ profile: _profile, ...site }) => site);
  },

  async footfall(q: RangeQuery, signal?: AbortSignal): Promise<FootfallResponse> {
    await delay(signal);
    const site = requireSite(q.siteId);
    const footfall = countEntriesPerDay(site, q.fromUtc, q.toUtc).reduce((s, d) => s + d.count, 0);
    return { ...q, footfall };
  },

  async dwell(q: RangeQuery, signal?: AbortSignal): Promise<DwellResponse> {
    await delay(signal);
    const site = requireSite(q.siteId);
    const now = Date.now();
    const done = datesInRange(site, q.fromUtc, q.toUtc)
      .flatMap((d) => generateDay(site, d).visits)
      .filter((v) => v.entryUtc >= q.fromUtc && v.entryUtc <= q.toUtc && v.exitUtc <= now);
    const total = done.reduce((s, v) => s + (v.exitUtc - v.entryUtc) / MINUTE, 0);
    return { ...q, avgDwellMinutes: done.length ? round(total / done.length, 2) : 0, dwellRecords: done.length };
  },

  async occupancy(q: RangeQuery, signal?: AbortSignal): Promise<OccupancyResponse> {
    await delay(signal);
    const site = requireSite(q.siteId);
    const buckets = occupancyByHour(site, q.fromUtc, q.toUtc).map((b) => ({
      utc: b.utc,
      local: b.local,
      avg: round(b.male + b.female, 1),
    }));
    return { ...q, timezone: site.timezone, buckets };
  },

  async demographics(q: RangeQuery, signal?: AbortSignal): Promise<DemographicsResponse> {
    await delay(signal);
    const site = requireSite(q.siteId);
    const buckets = occupancyByHour(site, q.fromUtc, q.toUtc).map((b) => ({
      utc: b.utc,
      local: b.local,
      male: round(b.male, 1),
      female: round(b.female, 1),
    }));
    return { ...q, timezone: site.timezone, buckets };
  },

  async entries(q: EntriesQuery, signal?: AbortSignal): Promise<EntriesResponse> {
    await delay(signal);
    const site = requireSite(q.siteId);
    const now = Date.now();
    const cut = Math.min(q.toUtc, now);
    const pageSize = Math.max(1, q.pageSize || 50);
    const pageNumber = Math.max(1, q.pageNumber || 1);

    // Newest first, like the real API. Only generate the days this page needs.
    const perDay = countEntriesPerDay(site, q.fromUtc, q.toUtc).reverse();
    const totalRecords = perDay.reduce((s, d) => s + d.count, 0);
    let skip = (pageNumber - 1) * pageSize;
    const records: EntryRecord[] = [];
    for (const { date, count } of perDay) {
      if (records.length >= pageSize) break;
      if (skip >= count) {
        skip -= count;
        continue;
      }
      const dayVisits = generateDay(site, date)
        .visits.filter((v) => v.entryUtc >= q.fromUtc && v.entryUtc <= cut)
        .reverse();
      for (const v of dayVisits.slice(skip, skip + pageSize - records.length)) records.push(toRecord(site, v, now));
      skip = 0;
    }

    return {
      ...q,
      pageSize,
      pageNumber,
      totalRecords,
      totalPages: Math.max(1, Math.ceil(totalRecords / pageSize)),
      records,
    };
  },
};
