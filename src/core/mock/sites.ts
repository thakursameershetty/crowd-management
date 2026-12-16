import type { SecurityLevel, Site } from '@/contracts';

/**
 * Mock venues. Names, cities and timezones match the staging backend; each has
 * a traffic profile so the charts show realistic daily patterns.
 */

interface TrafficProfile {
  /** Average entries on a normal weekday. */
  dailyVisits: number;
  /** Multiplier applied on Saturday/Sunday. */
  weekendFactor: number;
  /** Relative arrival rate for each local hour 0–23. */
  hourly: readonly number[];
  /** Median visit length in minutes. */
  medianDwellMin: number;
  /** Share of male visitors (0–1). */
  maleShare: number;
}

export interface MockSite extends Site {
  profile: TrafficProfile;
}

// Arrival curves (relative, per local hour).
const MALL = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.3, 1.2, 2.2, 3.3, 3.9, 3.5, 3.2, 3.4, 4.1, 4.9, 5.2, 4.3, 3, 1.4, 0.3];
const AIRPORT = [1, 0.6, 0.4, 0.4, 0.9, 2.2, 3.6, 4.1, 3.7, 3.1, 2.8, 2.8, 3, 3, 3.1, 3.3, 3.7, 4.1, 4, 3.6, 3, 2.4, 1.8, 1.3];
const STATION = [0.2, 0, 0, 0, 0, 0.7, 2.6, 6.2, 7, 4, 2.1, 1.8, 2.3, 2, 1.8, 2.1, 3.2, 6.3, 7.1, 4.4, 3, 2, 1.2, 0.5];
const RESORT = [0.4, 0.2, 0, 0, 0, 0, 0.2, 0.6, 1.2, 2, 2.6, 3, 3.4, 3.4, 3.2, 3.1, 3.3, 3.8, 4.4, 4.8, 4.6, 3.8, 2.6, 1.2];

const zones = (prefix: string, name: string) =>
  (['high', 'medium', 'low'] as SecurityLevel[]).map((level, i) => ({
    zoneId: `${prefix}-z${i + 1}`,
    name: `${name} ${level.toUpperCase()} Zone`,
    securityLevel: level,
  }));

export const MOCK_SITES: MockSite[] = [
  {
    siteId: '8bd0d580-fdac-44a4-a6e4-367253099c4e',
    name: 'Dubai Mall',
    city: 'Dubai',
    country: 'UAE',
    timezone: 'Asia/Dubai',
    zones: zones('dxb', 'Dubai Mall'),
    profile: { dailyVisits: 9000, weekendFactor: 1.35, hourly: MALL, medianDwellMin: 55, maleShare: 0.54 },
  },
  {
    siteId: 'd72e36d3-ca6c-4051-8b16-170d220d8df9',
    name: 'San Francisco International Airport',
    city: 'San Francisco',
    country: 'USA',
    timezone: 'America/Los_Angeles',
    zones: zones('sfo', 'San Francisco International Airport'),
    profile: { dailyVisits: 15000, weekendFactor: 1.05, hourly: AIRPORT, medianDwellMin: 95, maleShare: 0.56 },
  },
  {
    siteId: 'd29c089c-718d-4678-993b-dc264d3b06a2',
    name: 'Phoenix Marketcity Bengaluru',
    city: 'Bengaluru',
    country: 'India',
    timezone: 'Asia/Kolkata',
    zones: zones('blr', 'Phoenix Marketcity Bengaluru'),
    profile: { dailyVisits: 7000, weekendFactor: 1.5, hourly: MALL, medianDwellMin: 65, maleShare: 0.52 },
  },
  {
    siteId: 'b0fa4e2a-2159-42e7-b97b-2a9d481158f6',
    name: 'Tokyo Station',
    city: 'Tokyo',
    country: 'Japan',
    timezone: 'Asia/Tokyo',
    zones: zones('tyo', 'Tokyo Station'),
    profile: { dailyVisits: 22000, weekendFactor: 0.6, hourly: STATION, medianDwellMin: 12, maleShare: 0.58 },
  },
  {
    siteId: 'a25fcaa4-583a-481f-b45a-7c53f4b09245',
    name: 'Marina Bay Sands',
    city: 'Singapore',
    country: 'Singapore',
    timezone: 'Asia/Singapore',
    zones: zones('sin', 'Marina Bay Sands'),
    profile: { dailyVisits: 8000, weekendFactor: 1.3, hourly: RESORT, medianDwellMin: 75, maleShare: 0.5 },
  },
];

/** Share of visits going to the high / medium / low security zones. */
export const ZONE_WEIGHTS = [0.2, 0.3, 0.5] as const;
/** Dwell multiplier per zone: people pass through secure areas faster. */
export const ZONE_DWELL_FACTOR = [0.7, 1, 1.2] as const;

export const findMockSite = (siteId: string) => MOCK_SITES.find((s) => s.siteId === siteId);

export const MALE_NAMES = [
  'James', 'Omar', 'Arjun', 'Kenji', 'Liam', 'Mateo', 'Rahul', 'Daniel', 'Hiroshi', 'Ethan', 'Yusuf', 'Wei',
  'Noah', 'Carlos', 'Vikram', 'Lucas', 'Ahmed', 'Ryan', 'Takumi', 'Samuel', 'Aditya', 'Marcus', 'Leo', 'Ivan',
  'Benjamin', 'Hassan', 'Kai', 'Rohan', 'David', 'Felix',
] as const;
export const FEMALE_NAMES = [
  'Emma', 'Aisha', 'Priya', 'Yuki', 'Sofia', 'Olivia', 'Fatima', 'Ananya', 'Mei', 'Isabella', 'Sara', 'Hana',
  'Chloe', 'Layla', 'Kavya', 'Mia', 'Zara', 'Grace', 'Sakura', 'Nadia', 'Ava', 'Elena', 'Riya', 'Lina',
  'Charlotte', 'Amira', 'Nora', 'Ishita', 'Lucia', 'Maya',
] as const;
export const LAST_NAMES = [
  'Smith', 'Khan', 'Sharma', 'Tanaka', 'Garcia', 'Lee', 'Al Mansoori', 'Patel', 'Nakamura', 'Brown', 'Chen',
  'Rodriguez', 'Haddad', 'Iyer', 'Suzuki', 'Wilson', 'Ali', 'Kim', 'Martin', 'Reddy', 'Sato', 'Lopez', 'Wong',
  'Nair', 'Taylor', 'Hussein', 'Kobayashi', 'Anderson', 'Menon', 'Tan', 'Rossi', 'Fernandes', 'Ito', 'Clark',
] as const;
