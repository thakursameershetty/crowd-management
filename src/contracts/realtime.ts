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
