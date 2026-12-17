import { useNow } from '@/shared/hooks/useNow';
import type { Site } from '@/contracts';
import { actionIcon, isEntryAction, useRealtime } from '@/modules/realtime';
import { createElement } from 'react';
import { capitalize, timeAgo, zoneShortName } from '@/shared/lib/format';
import { Card } from '@/shared/ui/Card';
import { Link } from 'react-router-dom';
import { ActivityIcon, ChevronRightIcon } from '@/shared/icons/animated';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';

/* More than ever fit: the card's height is set by the layout (see .bento__feed),
   and the list shows as many rows as that height holds, fading out at the end. */
const MAX_ITEMS = 14;

/** Real-time entry/exit stream for the selected site (socket `alert` events). */
export function ActivityFeedCard({ site }: { site: Site }) {
  const { alerts, status } = useRealtime();
  // "12s ago" labels refresh every 5s (and rest while the tab is hidden)
  const now = useNow(5000);
  const moreIcon = useIconAnimation();

  const items = alerts.filter((a) => !a.siteId || a.siteId === site.siteId).slice(0, MAX_ITEMS);

  return (
    <Card
      title="Live activity"
      icon={ActivityIcon}
      info={{
        label: 'What does Live activity show?',
        content: (
          <>
            Each <strong>entry and exit</strong> at this site as the venue's sensors report it, newest at the top, with the person,
            the zone and how long ago it happened. The dot beside the title is the live feed: <strong>green</strong> when connected.
            It shows the latest few; <strong>View all activity</strong> opens the full visitor log.
          </>
        ),
      }}
      subtitle="Entries and exits as they happen"
      className="activity"
      actions={
        <span className={`live-dot live-dot--${status}`} title={`Feed ${status}`} role="img" aria-label={`Live feed ${status}`} />
      }
    >
      {items.length === 0 ? (
        <div className="activity__empty">
          <span className="activity__radar" aria-hidden />
          <p>{status === 'connected' ? 'Listening for entries and exits…' : 'Connecting to the live feed…'}</p>
        </div>
      ) : (
        <ul className="activity__list" aria-live="polite">
          {items.map((a) => {
            // zone entries are entries too (they used to read as "left")
            const isEntry = isEntryAction(a.action);
            return (
              <li key={a.id} className="activity__item">
                {/* the same icon per type as the alerts: door for the venue, square for a zone */}
                <span className={`activity__icon ${isEntry ? 'is-entry' : 'is-exit'} is-new`} aria-hidden>
                  {createElement(actionIcon(a.action), { size: 16, strokeWidth: 2 })}
                </span>
                <div className="activity__text">
                  <p>
                    <strong>{a.personName ?? 'Visitor'}</strong> {isEntry ? 'entered' : 'left'}
                  </p>
                  <p className="muted">
                    <span className={`level-dot level-dot--${a.severity}`} aria-hidden />
                    {a.zoneName ? zoneShortName(a.zoneName, site.name) : 'Unknown zone'} · {capitalize(a.severity)} security
                  </p>
                </div>
                <time className="activity__time">{timeAgo(a.receivedAt, now)}</time>
              </li>
            );
          })}
        </ul>
      )}

      {/* the full record: the visitor log, for the same site and day */}
      <Link to="/entries" className="activity__more" {...moreIcon.trigger}>
        View all activity
        <ChevronRightIcon {...moreIcon.icon} size={16} />
      </Link>
    </Card>
  );
}
