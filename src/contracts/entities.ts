// Shapes below match the live API at /api-docs (verified against real responses).

export type SecurityLevel = 'high' | 'medium' | 'low';

export interface Zone {
  zoneId: string;
  name: string;
  securityLevel: SecurityLevel;
}

export interface Site {
  siteId: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  zones: Zone[];
}

/** Every analytics endpoint takes a site and a UTC epoch-millis window. */
export interface RangeQuery {
  siteId: string;
  fromUtc: number;
  toUtc: number;
}

export interface FootfallResponse extends RangeQuery {
  footfall: number;
}

export interface DwellResponse extends RangeQuery {
  avgDwellMinutes: number;
  dwellRecords: number;
}

export interface OccupancyBucket {
  utc: number;
  local: string; // "dd/MM/yyyy HH:mm:ss" in the site's timezone
  avg: number;
}

export interface OccupancyResponse extends RangeQuery {
  timezone: string;
  buckets: OccupancyBucket[];
}

export interface DemographicsBucket {
  utc: number;
  local: string;
  male: number;
  female: number;
}

export interface DemographicsResponse extends RangeQuery {
  timezone: string;
  buckets: DemographicsBucket[];
}

export interface EntryRecord {
  personId: string;
  personName: string;
  gender: string;
  zoneId: string;
  zoneName: string;
  severity: string;
  entryUtc: number;
  entryLocal: string;
  exitUtc: number | null;
  exitLocal: string | null;
  dwellMinutes: number | null;
}

export interface EntriesQuery extends RangeQuery {
  pageSize: number;
  pageNumber: number;
}

export interface EntriesResponse extends RangeQuery {
  pageSize: number;
  pageNumber: number;
  totalRecords: number;
  totalPages: number;
  records: EntryRecord[];
}

export interface AuthUser {
  email: string;
  name: string;
  role: string;
  exp: number; // seconds since epoch
}
