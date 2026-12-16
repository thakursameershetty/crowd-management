import type { ReactNode } from 'react';
import type { AlertEvent } from '@/contracts';
import { timeAgo, zoneShortName } from '@/shared/lib/format';
import { actionLabel, isEntryAction } from '../lib/alerts';
import { ArrowDownLeftIcon, ArrowUpRightIcon } from '@/shared/icons/animated';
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
  const entry = isEntryAction(a.action);
  const Arrow = entry ? ArrowDownLeftIcon : ArrowUpRightIcon;
  const zone = a.zoneName ? zoneShortName(a.zoneName, a.siteName ?? '') : 'Unknown zone';
  return (
    <li className="alert-row">
      <span className={`alert-row__icon ${entry ? 'is-entry' : 'is-exit'}`} aria-hidden>
        {animate ? <PlayOnMount icon={Arrow} size={16} /> : <Arrow size={16} />}
      </span>
      <div className="alert-row__text">
        <p className="alert-row__title">
          <strong>{actionLabel(a.action)}</strong>
          {a.personName && <span> · {name ?? a.personName}</span>}
        </p>
        <p className="alert-row__meta">
          <span className={`level-dot level-dot--${a.severity}`} aria-hidden />
          <span>{zone}</span>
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
