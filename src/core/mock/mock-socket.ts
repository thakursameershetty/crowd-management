import { addDays, todayIn } from '@/shared/lib/time';
import { generateDay, type Visit } from './generator';
import { MOCK_SITES, type MockSite } from './sites';

/**
 * Stand-in for the Socket.IO server. Every TICK_MS it looks at the simulated
 * visits that entered or exited since the last tick and emits:
 *   - `alert`          { action, siteId, siteName, zoneId, zoneName, severity, personName, ts }
 *   - `live_occupancy` { siteId, siteName, occupancy, zones: [{ zoneId, zoneName, occupancy }], ts }
 * Because it reads the same visits as the mock API, live numbers match the charts.
 */

type Handler = (data: unknown) => void;

const TICK_MS = 3000;

/** Today's and yesterday's visits (late visitors from yesterday may still be inside). */
function recentVisits(site: MockSite, now: number): Visit[] {
  const today = todayIn(site.timezone, now);
  return [addDays(today, -1), today].flatMap((d) => generateDay(site, d).visits);
}

export class MockSocket {
  private handlers = new Map<string, Set<Handler>>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = Date.now();
  connected = false;

  constructor() {
    // Connect asynchronously, like a real socket.
    setTimeout(() => {
      this.connected = true;
      this.emit('connect', undefined);
      this.tick(true);
      this.timer = setInterval(() => this.tick(false), TICK_MS);
    }, 300);
  }

  on(event: string, handler: Handler) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(handler);
    return this;
  }

  removeAllListeners() {
    this.handlers.clear();
    return this;
  }

  disconnect() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.connected) {
      this.connected = false;
      this.emit('disconnect', 'io client disconnect');
    }
    return this;
  }

  private emit(event: string, data: unknown) {
    this.handlers.get(event)?.forEach((h) => h(data));
  }

  private tick(initial: boolean) {
    const now = Date.now();
    const since = this.lastTick;
    this.lastTick = now;

    for (const site of MOCK_SITES) {
      const visits = recentVisits(site, now);

      // live_occupancy, shaped like the real server's: one event per zone,
      // each carrying that zone's count and the whole site's.
      const perZone = site.zones.map(() => 0);
      const gender = { male: 0, female: 0 };
      for (const v of visits) {
        if (v.entryUtc <= now && v.exitUtc > now) {
          perZone[v.zoneIdx]++;
          gender[v.gender === 'female' ? 'female' : 'male']++;
        }
      }
      const siteOccupancy = perZone.reduce((s, n) => s + n, 0);
      site.zones.forEach((z, i) =>
        this.emit('live_occupancy', {
          ts: now,
          siteId: site.siteId,
          siteOccupancy,
          zoneId: z.zoneId,
          zoneOccupancy: perZone[i],
          genderCount: gender,
        }),
      );

      if (initial) continue; // no backlog of alerts on connect

      // alert: entries and exits that happened since the last tick.
      const events: { action: 'entry' | 'exit'; v: Visit; ts: number }[] = [];
      for (const v of visits) {
        if (v.entryUtc > since && v.entryUtc <= now) events.push({ action: 'entry', v, ts: v.entryUtc });
        if (v.exitUtc > since && v.exitUtc <= now) events.push({ action: 'exit', v, ts: v.exitUtc });
      }
      events
        // every event, in order — like the real server, one alert per entry/exit,
        // so live In/Out counts built from them are exact
        .sort((a, b) => a.ts - b.ts)
        .forEach(({ action, v, ts }) => {
          const zone = site.zones[v.zoneIdx];
          // the real server's alert shape
          this.emit('alert', {
            ts,
            eventId: `${v.personId}-${action}`,
            direction: action,
            personName: v.personName,
            severity: zone.securityLevel,
            zoneId: zone.zoneId,
            zoneName: zone.name,
            siteName: site.name,
            siteId: site.siteId,
          });
        });
    }
  }
}
