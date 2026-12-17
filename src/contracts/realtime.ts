// Real-time (Socket.IO) event shapes after parsing, shared by every module that
// reads the live feed. Raw payloads are documented in modules/realtime.

export interface AlertEvent {
  id: string;
  receivedAt: number;
  action: string; // "entry" | "exit" | ...
  siteId?: string;
  siteName?: string;
  zoneName?: string;
  severity: string;
  personName?: string;
  raw: unknown;
  /** Set on alerts that need attention: movement in a high-security zone, or a zone filling up fast. */
  kind?: 'movement' | 'crowding';
  /** A short explanation, e.g. "20 → 31 people in 7 min" for crowding. */
  detail?: string;
}

export interface OccupancyEvent {
  siteId?: string;
  zoneId?: string;
  zoneName?: string;
  count: number;
  /** Per-zone breakdown when the event carries one. */
  zones?: ZoneCount[];
  receivedAt: number;
}

export interface ZoneCount {
  zoneId?: string;
  zoneName?: string;
  count: number;
}

export interface FlowLog {
  in: number[];
  out: number[];
}
