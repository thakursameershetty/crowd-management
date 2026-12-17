import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import { MAX_ALERTS, SOCKET_URL, USE_MOCK } from '@/core/config';
import { MockSocket } from '@/core/mock/mock-socket';
import { isHidden } from '@/shared/lib/visibility';
import type { AlertEvent, FlowLog, OccupancyEvent, ZoneCount } from '@/contracts';
import { useAuth } from '@/modules/auth';
import { useSite } from '@/modules/sites';
import { createCrowdingDetector } from '../lib/crowding';
import { getAlertPrefs, SENSITIVITY, subscribeAlertPrefs, useAlertPrefs, wantsAlert } from '../lib/alert-prefs';

/*
 * Real-time feed (brief §6). Events: `alert` and `live_occupancy`.
 * Their payloads are not in Swagger. What the server actually sends:
 *   alert          { ts, eventId, direction: "entry"|"exit", personName, severity,
 *                    zoneId, zoneName, siteId, siteName }
 *   live_occupancy { ts, siteId, siteOccupancy, zoneId, zoneOccupancy,
 *                    genderCount: { male, female } }   — one event per zone
 * The parsers still accept a few other common field names, and keep the raw payload.
 */

type Status = 'connecting' | 'connected' | 'disconnected';

interface SocketContextValue {
  status: Status;
  /** Every entry and exit from the feed (activity card, live in/out counts). */
  alerts: AlertEvent[];
  /** What the bell and the Alerts page show: high-security movement and zones filling up. */
  attention: AlertEvent[];
  /** Unread attention alerts at the selected site: what the bell counts, and what its panel shows first. */
  unread: number;
  /** Unread attention alerts at every other site (hidden while "This site only" is on). */
  unreadElsewhere: number;
  /** Marks read what is on screen: the selected site's alerts, or every site's. */
  markRead: (scope: 'site' | 'all') => void;
  clearAttention: () => void;
  /** Latest occupancy keyed by `${siteId}|${zoneId ?? '*'}`. */
  occupancy: Record<string, OccupancyEvent>;
  /** Entry/exit times per site from `alert` events, last FLOW_KEEP_MS only. */
  flow: Record<string, FlowLog>;
  /** When the feed (re)connected — counts before this are unknown. */
  connectedAt: number | null;
}

/** Live events are committed to React at most this often (one render per batch). */
const FLUSH_MS = 500;

/** How much entry/exit history to keep per site. */
const FLOW_KEEP_MS = 15 * 60_000;

/** The subset of the Socket.IO client API we use; MockSocket implements it too. */
interface RealtimeSocket {
  on(event: string, handler: (data: unknown) => void): unknown;
  removeAllListeners(): unknown;
  disconnect(): unknown;
}

const SocketContext = createContext<SocketContextValue | null>(null);

type Dict = Record<string, unknown>;
const pick = (o: Dict, ...keys: string[]) => keys.map((k) => o[k]).find((v) => v != null);
const str = (v: unknown) => (v == null ? undefined : String(v));
const nested = (o: Dict, key: string): Dict => (o[key] && typeof o[key] === 'object' ? (o[key] as Dict) : {});

function toAlert(data: unknown): AlertEvent {
  const o = (data && typeof data === 'object' ? data : {}) as Dict;
  const zone = nested(o, 'zone');
  const site = nested(o, 'site');
  return {
    id: str(pick(o, 'eventId', 'id')) ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    receivedAt: Number(pick(o, 'ts', 'timestamp', 'eventUtc', 'utc')) || Date.now(),
    action: String(pick(o, 'direction', 'action', 'actionType', 'type', 'event') ?? 'event').toLowerCase(),
    siteId: str(pick(o, 'siteId') ?? site.siteId),
    siteName: str(pick(o, 'siteName') ?? site.name),
    zoneName: str(pick(o, 'zoneName') ?? zone.name ?? (typeof o.zone === 'string' ? o.zone : undefined)),
    severity: String(pick(o, 'severity', 'securityLevel', 'level') ?? zone.securityLevel ?? 'low').toLowerCase(),
    personName: str(pick(o, 'personName', 'name')),
    raw: data,
  };
}

const COUNT_KEYS = ['occupancy', 'liveOccupancy', 'count', 'current', 'total', 'value'];

function toZones(value: unknown): ZoneCount[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const zones = value
    .map((z) => (z && typeof z === 'object' ? (z as Dict) : {}))
    .map((z) => ({
      zoneId: str(pick(z, 'zoneId', 'id')),
      zoneName: str(pick(z, 'zoneName', 'name')),
      count: Number(pick(z, ...COUNT_KEYS)),
    }))
    .filter((z) => Number.isFinite(z.count));
  return zones.length ? zones : undefined;
}

/** The server's shape: one zone's count plus the whole site's, in one event. */
function toZoneUpdate(data: unknown): { siteId: string; siteCount: number; zoneId: string; zoneCount: number } | null {
  const o = (data && typeof data === 'object' ? data : {}) as Dict;
  const siteCount = Number(o.siteOccupancy);
  const zoneCount = Number(o.zoneOccupancy);
  if (o.siteId == null || o.zoneId == null || !Number.isFinite(siteCount) || !Number.isFinite(zoneCount)) return null;
  return { siteId: String(o.siteId), siteCount, zoneId: String(o.zoneId), zoneCount };
}

function toOccupancy(data: unknown): OccupancyEvent | null {
  const o = (data && typeof data === 'object' ? data : {}) as Dict;
  const zones = toZones(o.zones);
  const raw = Number(pick(o, ...COUNT_KEYS));
  const count = Number.isFinite(raw) ? raw : zones ? zones.reduce((s, z) => s + z.count, 0) : NaN;
  if (!Number.isFinite(count)) return null;
  return {
    zones,
    siteId: str(pick(o, 'siteId') ?? nested(o, 'site').siteId),
    zoneId: str(pick(o, 'zoneId', 'floorId') ?? nested(o, 'zone').zoneId),
    zoneName: str(pick(o, 'zoneName', 'floorName') ?? nested(o, 'zone').name),
    count,
    receivedAt: Date.now(),
  };
}

export function SocketProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [status, setStatus] = useState<Status>('connecting');
  const [alerts, setAlerts] = useState<AlertEvent[]>([]);
  const [attention, setAttention] = useState<AlertEvent[]>([]);
  // zone names and security levels, for naming a zone that fills up (the feed only sends ids)
  const { sites, site } = useSite();
  const sitesRef = useRef(sites);
  useEffect(() => {
    sitesRef.current = sites;
  }, [sites]);
  const [flow, setFlow] = useState<Record<string, FlowLog>>({});
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  // unread attention alerts per site ('*' = no site in the payload)
  const [unreadBySite, setUnreadBySite] = useState<Record<string, number>>({});
  const [occupancy, setOccupancy] = useState<Record<string, OccupancyEvent>>({});

  useEffect(() => {
    if (!token) return;
    const socket: RealtimeSocket = USE_MOCK
      ? new MockSocket()
      : (io(SOCKET_URL, { transports: ['websocket'], auth: { token } }) as unknown as RealtimeSocket);

    socket.on('connect', () => {
      setStatus('connected');
      setConnectedAt(Date.now());
      setFlow({}); // a gap in the feed means the old counts are incomplete
    });
    socket.on('disconnect', () => setStatus('disconnected'));
    socket.on('connect_error', () => setStatus('disconnected'));

    /* ── Batching ─────────────────────────────────────────────
       Events are parsed into a buffer and committed together: at most every
       FLUSH_MS while the tab is visible, and while it is hidden not at all —
       the buffer is committed once when the tab comes back. One render per
       batch instead of one per event, and no pile-up of stale updates on
       return. The buffer stays bounded: alerts are capped, occupancy keeps
       the latest value per key, and flow drops anything past FLOW_KEEP_MS. */
    const buf = { alerts: [] as AlertEvent[], attention: [] as AlertEvent[], unread: {} as Record<string, number>, flow: {} as Record<string, FlowLog>, occupancy: {} as Record<string, OccupancyEvent> };
    let timer = 0;
    /* latest count per zone, per site: the server reports one zone at a time */
    const zoneTally: Record<string, Record<string, number>> = {};
    const crowding = createCrowdingDetector(() => SENSITIVITY[getAlertPrefs().sensitivity]);

    const flush = () => {
      timer = 0;
      if (!buf.alerts.length && !buf.attention.length && !Object.keys(buf.unread).length && !Object.keys(buf.flow).length && !Object.keys(buf.occupancy).length) return;
      const { alerts: newAlerts, attention: newAttention, unread: newUnread, flow: newFlow, occupancy: newOcc } = buf;
      buf.alerts = [];
      buf.attention = [];
      buf.unread = {};
      buf.flow = {};
      buf.occupancy = {};
      const cutoff = Date.now() - FLOW_KEEP_MS;
      // React batches these into a single render
      if (newAlerts.length) setAlerts((prev) => [...newAlerts.reverse(), ...prev].slice(0, MAX_ALERTS));
      if (newAttention.length) setAttention((prev) => [...newAttention.reverse(), ...prev].slice(0, MAX_ALERTS));
      if (Object.keys(newUnread).length) {
        setUnreadBySite((prev) => {
          const next = { ...prev };
          for (const [k, n] of Object.entries(newUnread)) next[k] = (next[k] ?? 0) + n;
          return next;
        });
      }
      if (Object.keys(newOcc).length) setOccupancy((prev) => ({ ...prev, ...newOcc }));
      if (Object.keys(newFlow).length) {
        setFlow((prev) => {
          const next = { ...prev };
          for (const [siteId, add] of Object.entries(newFlow)) {
            const log = next[siteId] ?? { in: [], out: [] };
            next[siteId] = {
              in: [...log.in, ...add.in].filter((t) => t >= cutoff),
              out: [...log.out, ...add.out].filter((t) => t >= cutoff),
            };
          }
          return next;
        });
      }
    };
    const schedule = () => {
      if (timer || isHidden()) return; // hidden: hold until the tab is back
      timer = window.setTimeout(flush, FLUSH_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timer);
        flush();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    socket.on('alert', (data: unknown) => {
      if (import.meta.env.DEV) console.debug('[socket] alert', data);
      const ev = toAlert(data);
      buf.alerts.push(ev);
      if (buf.alerts.length > MAX_ALERTS) buf.alerts.splice(0, buf.alerts.length - MAX_ALERTS);
      // only movement the user asked about (high-security zones by default) needs
      // attention; the rest is routine (it is all in the visitor log and activity card)
      const movement: AlertEvent = { ...ev, kind: 'movement' };
      if (wantsAlert(getAlertPrefs(), movement)) {
        buf.attention.push(movement);
        buf.unread[ev.siteId ?? '*'] = (buf.unread[ev.siteId ?? '*'] ?? 0) + 1;
      }
      // Count entries and exits per site: the REST API has no exit counts, but
      // the brief's alert event fires on every entry and every exit.
      if (ev.siteId && (ev.action === 'entry' || ev.action === 'exit')) {
        const log = (buf.flow[ev.siteId] ??= { in: [], out: [] });
        const list = ev.action === 'entry' ? log.in : log.out;
        list.push(ev.receivedAt);
        // long absences: keep only what the window can still use
        if (list.length > 5000) {
          const cutoff = Date.now() - FLOW_KEEP_MS;
          const keep = list.filter((t) => t >= cutoff);
          list.length = 0;
          list.push(...keep);
        }
      }
      schedule();
    });

    socket.on('live_occupancy', (data: unknown) => {
      if (import.meta.env.DEV) console.debug('[socket] live_occupancy', data);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        const z = toZoneUpdate(item);
        if (z) {
          const tally = (zoneTally[z.siteId] ??= {});
          tally[z.zoneId] = z.zoneCount;
          const now = Date.now();
          const rise = crowding(`${z.siteId}|${z.zoneId}`, z.zoneCount, now);
          if (rise) {
            const site = sitesRef.current.find((s) => s.siteId === z.siteId);
            const zone = site?.zones.find((x) => x.zoneId === z.zoneId);
            const warning: AlertEvent = {
              id: `crowding-${z.siteId}-${z.zoneId}-${now}`,
              receivedAt: now,
              action: 'crowding',
              kind: 'crowding',
              siteId: z.siteId,
              siteName: site?.name,
              zoneName: zone?.name,
              severity: zone?.securityLevel ?? 'medium',
              detail: `${rise.from} → ${rise.to} people in ${rise.minutes} min`,
              raw: null,
            };
            if (wantsAlert(getAlertPrefs(), warning)) {
              buf.attention.push(warning);
              buf.unread[z.siteId] = (buf.unread[z.siteId] ?? 0) + 1;
            }
          }
          buf.occupancy[`${z.siteId}|*`] = {
            siteId: z.siteId,
            count: z.siteCount,
            zones: Object.entries(tally).map(([zoneId, count]) => ({ zoneId, count })),
            receivedAt: Date.now(),
          };
          continue;
        }
        const ev = toOccupancy(item);
        if (ev) buf.occupancy[`${ev.siteId ?? '*'}|${ev.zoneId ?? '*'}`] = ev;
      }
      schedule();
    });

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [token]);

  // new settings apply at once: drop what the user no longer wants, and start the count afresh
  useEffect(
    () =>
      subscribeAlertPrefs(() => {
        const prefs = getAlertPrefs();
        setAttention((prev) => prev.filter((a) => wantsAlert(prefs, a)));
        setUnreadBySite({});
      }),
    [],
  );

  const siteId = site?.siteId;
  const markRead = useCallback(
    (scope: 'site' | 'all') =>
      setUnreadBySite((prev) => {
        if (scope === 'all' || !siteId) return Object.keys(prev).length ? {} : prev;
        if (!prev[siteId] && !prev['*']) return prev;
        const { [siteId]: _site, ['*']: _none, ...rest } = prev;
        return rest;
      }),
    [siteId],
  );
  // alerts without a site belong to every site's view; "Start with: All sites" counts every site
  const { siteOnly: countSiteOnly } = useAlertPrefs();
  const unread = siteId && countSiteOnly ? (unreadBySite[siteId] ?? 0) + (unreadBySite['*'] ?? 0) : Object.values(unreadBySite).reduce((a, b) => a + b, 0);
  const unreadElsewhere = Object.entries(unreadBySite).reduce((sum, [k, n]) => (k === siteId || k === '*' ? sum : sum + n), 0);
  // clears the attention list only: the activity card and live counts keep the full feed
  const clearAttention = useCallback(() => {
    setAttention([]);
    setUnreadBySite({});
  }, []);

  return (
    <SocketContext.Provider value={{ status, alerts, attention, unread, unreadElsewhere, markRead, clearAttention, occupancy, flow, connectedAt }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useRealtime must be used inside <SocketProvider>');
  return ctx;
}

/**
 * Live occupancy for a site from socket events: a site-level event wins;
 * otherwise the sum of the latest per-zone counts. null = no live data yet.
 */
export function liveOccupancyFor(
  occupancy: Record<string, OccupancyEvent>,
  siteId: string,
): { count: number; updatedAt: number; zones: ZoneCount[] } | null {
  const siteLevel = occupancy[`${siteId}|*`];
  if (siteLevel) return { count: siteLevel.count, updatedAt: siteLevel.receivedAt, zones: siteLevel.zones ?? [] };
  const zones = Object.values(occupancy).filter((e) => e.siteId === siteId && e.zoneId);
  if (!zones.length) return null;
  return {
    count: zones.reduce((sum, z) => sum + z.count, 0),
    updatedAt: Math.max(...zones.map((z) => z.receivedAt)),
    zones: zones.map((z) => ({ zoneId: z.zoneId, zoneName: z.zoneName, count: z.count })),
  };
}

/**
 * People in and out of a site over the last `windowMs`, from the live feed.
 * `since` is where the count actually starts: the window's start, or the
 * moment the feed connected if that was more recent (earlier events unseen).
 */
export function flowFor(
  flow: Record<string, FlowLog>,
  connectedAt: number | null,
  siteId: string,
  windowMs: number,
  now: number,
): { in: number; out: number; since: number; partial: boolean } | null {
  if (connectedAt == null) return null;
  const start = now - windowMs;
  const since = Math.max(start, connectedAt);
  const log = flow[siteId] ?? { in: [], out: [] };
  return {
    in: log.in.filter((t) => t >= since && t <= now).length,
    out: log.out.filter((t) => t >= since && t <= now).length,
    since,
    partial: connectedAt > start,
  };
}
