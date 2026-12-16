import { sitesApi } from '../services/sites-api';
import { LATEST_DATA_LOOKBACK_DAYS } from '@/core/config';
import { useSite } from '../context/SiteContext';
import { todayIn } from '@/shared/lib/time';
import { useAsync } from '@/shared/hooks/useAsync';

const prettyDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * Shown when the selected day has no activity. Looks up the most recent visit
 * for the site (entry-exit returns newest first) and offers to jump to that day.
 */
export function LatestDataHint() {
  const { site, setDate, date, today } = useSite();
  // today may simply not have started yet (e.g. a mall before opening time)
  const isToday = date === today;
  const siteId = site!.siteId;
  const tz = site!.timezone;

  const latest = useAsync(async (signal) => {
    const now = Date.now();
    const res = await sitesApi.entries(
      { siteId, fromUtc: now - LATEST_DATA_LOOKBACK_DAYS * 86_400_000, toUtc: now, pageSize: 1, pageNumber: 1 },
      signal,
    );
    const last = res.records[0];
    return last ? todayIn(tz, last.entryUtc) : null;
  }, [siteId, tz]);

  return (
    <div className="hint" role="status">
      <span>
        <strong>{isToday ? 'No visits yet today.' : 'No activity was recorded on this day.'}</strong>{' '}
        {latest.loading
          ? 'Looking for the most recent day with data…'
          : latest.data
            ? `The most recent data for ${site!.name} is from ${prettyDate(latest.data)}.`
            : latest.error
              ? 'Pick an earlier date from the date picker to explore historical data.'
              : `No visits were found in the last ${LATEST_DATA_LOOKBACK_DAYS} days.`}
      </span>
      {latest.data && (
        <button type="button" className="btn btn--primary btn--sm" onClick={() => setDate(latest.data!)}>
          View {prettyDate(latest.data)}
        </button>
      )}
    </div>
  );
}
