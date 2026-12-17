import type { ReactNode } from 'react';
import type { AlertEvent } from '@/contracts';
import { timeAgo, zoneShortName } from '@/shared/lib/format';
import { actionLabel, isEntryAction } from '../lib/alerts';
import { ArrowDownLeftIcon, ArrowUpRightIcon, UsersIcon } from '@/shared/icons/animated';
import { PlayOnMount } from '@/shared/icons/PlayOnMount';

const clockFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
const fullFmt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'medium' });

interface AlertRowProps {
  alert: AlertEvent;
  now: number;
  /** Play the arrow's animation as the row appears (the bell panel); off for long lists. */
  animate?: boolean;
  /** Replaces the person's name, e.g. with search matches marked. */
  name?: ReactNode;
  /** Show the site after the zone (off when the list is already one site's). */
  showSite?: boolean;
}

/** One alert: direction icon, what happened and to whom, where, and when. */
export function AlertRow({ alert: a, now, animate = false, name, showSite = true }: AlertRowProps) {
  const crowding = a.kind === 'crowding';
  const entry = isEntryAction(a.action);
  const Icon = crowding ? UsersIcon : entry ? ArrowDownLeftIcon : ArrowUpRightIcon;
  const zone = a.zoneName ? zoneShortName(a.zoneName, a.siteName ?? '') : 'Unknown zone';
  return (
    <li className="alert-row">
      <span className={`alert-row__icon ${crowding ? 'is-crowding' : entry ? 'is-entry' : 'is-exit'}`} aria-hidden>
        {animate ? <PlayOnMount icon={Icon} size={16} /> : <Icon size={16} />}
      </span>
      <div className="alert-row__text">
        <p className="alert-row__title">
          <strong>{actionLabel(a.action)}</strong>
          {crowding ? <span> · {zone}</span> : a.personName && <span> · {name ?? a.personName}</span>}
        </p>
        <p className="alert-row__meta">
          <span className={`level-dot level-dot--${a.severity}`} aria-hidden />
          {/* crowding: how fast it filled; movement: where */}
          <span>{crowding ? a.detail : zone}</span>
          {showSite && a.siteName && <span className="alert-row__site">· {a.siteName}</span>}
        </p>
      </div>
      <time className="alert-row__time" dateTime={new Date(a.receivedAt).toISOString()} title={fullFmt.format(a.receivedAt)}>
        <span>{clockFmt.format(a.receivedAt)}</span>
        <small>{timeAgo(a.receivedAt, now)}</small>
      </time>
    </li>
  );
}
