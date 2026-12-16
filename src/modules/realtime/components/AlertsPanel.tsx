import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRealtime } from '../context/SocketContext';
import { useSite } from '@/modules/sites';
import { formatNumber } from '@/shared/lib/format';
import { BellIcon, ChevronRightIcon } from '@/shared/icons/animated';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';
import { shouldAnimate } from '@/shared/lib/visibility';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { useNow } from '@/shared/hooks/useNow';
import { Sheet } from '@/shared/ui/Sheet';
import { Switch } from '@/shared/ui/Switch';
import { usePopover } from '@/shared/ui/usePopover';
import { AlertRow } from './AlertRow';
import { forSite } from '../lib/alerts';

const RING_EVERY_MS = 20_000;
/** The panel shows the newest few; the Alerts page has the rest, with search and filters. */
const PANEL_LIMIT = 20;

/** The list and the "view all" footer; mounted only while open, so its clock ticks only then. */
function PanelBody({ siteOnly, onViewAll }: { siteOnly: boolean; onViewAll: () => void }) {
  const { alerts } = useRealtime();
  const { site } = useSite();
  const now = useNow(10_000);
  const visible = siteOnly ? forSite(alerts, site?.siteId) : alerts;

  if (!visible.length) {
    return (
      <div className="alerts__empty">
        <span className="alerts__empty-icon" aria-hidden>
          <BellIcon size={20} />
        </span>
        <p>No alerts yet</p>
        <small>Entries and exits {siteOnly && site ? `at ${site.name} ` : ''}appear here as they happen.</small>
      </div>
    );
  }
  return (
    <ul className="alerts__list">
      {visible.slice(0, PANEL_LIMIT).map((a) => (
        <AlertRow key={a.id} alert={a} now={now} animate showSite={!siteOnly} />
      ))}
      {visible.length > PANEL_LIMIT && (
        <li className="alerts__more">
          <button type="button" onClick={onViewAll}>
            {formatNumber(visible.length - PANEL_LIMIT)} more in Alerts
          </button>
        </li>
      )}
    </ul>
  );
}

/** Bell button with the unread count; opens the latest alerts (popover, or a bottom sheet on phones). */
export function AlertsPanel() {
  const { alerts, unread, markAllRead, clearAlerts } = useRealtime();
  const navigate = useNavigate();
  const isPhone = useMediaQuery('(max-width: 640px)');
  // separate state for the sheet: it lives in <body>, outside the popover's root
  const { open: popOpen, setOpen: setPopOpen, close: closePop, rootRef } = usePopover();
  const [sheetOpen, setSheetOpen] = useState(false);
  const open = isPhone ? sheetOpen : popOpen;
  const [siteOnly, setSiteOnly] = useState(true);
  const bell = useIconAnimation();
  const ringBell = bell.start;
  const lastRing = useRef(0);

  // Ring the bell when new alerts arrive, at most every RING_EVERY_MS, so a
  // busy venue doesn't leave it swinging constantly.
  useEffect(() => {
    if (!unread || open || !shouldAnimate() || Date.now() - lastRing.current < RING_EVERY_MS) return;
    lastRing.current = Date.now();
    ringBell();
  }, [unread, open, ringBell]);

  // whatever is on screen while open counts as read
  useEffect(() => {
    if (open) markAllRead();
  }, [open, markAllRead, alerts.length]);

  const closeAll = () => {
    setSheetOpen(false);
    closePop(false);
  };
  const viewAll = () => {
    closeAll();
    navigate('/alerts');
  };

  const siteSwitch = <Switch checked={siteOnly} onChange={setSiteOnly} label="This site only" />;
  const footer = (
    <>
      <button type="button" className="btn btn--ghost btn--sm" onClick={clearAlerts} disabled={!alerts.length}>
        Clear
      </button>
      <button type="button" className="btn btn--primary btn--sm alerts__all" onClick={viewAll}>
        View all alerts
        <ChevronRightIcon size={16} aria-hidden />
      </button>
    </>
  );

  return (
    <div className="alerts" ref={rootRef}>
      <button
        type="button"
        className="icon-btn alerts__bell"
        aria-label={`Alerts${unread ? `, ${unread} unread` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (isPhone ? setSheetOpen(true) : setPopOpen(!popOpen))}
        {...bell.trigger}
      >
        <BellIcon {...bell.icon} size={20} />
        {unread > 0 && <span className="badge-count">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {isPhone ? (
        <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Live alerts" headerExtra={siteSwitch} footer={footer} className="alerts__sheet">
          <PanelBody siteOnly={siteOnly} onViewAll={viewAll} />
        </Sheet>
      ) : (
        popOpen && (
          <div className="alerts__panel popover popover--end" role="dialog" aria-label="Live alerts">
            <header className="alerts__head">
              <h3 className="alerts__title">Live alerts</h3>
              {siteSwitch}
            </header>
            <PanelBody siteOnly={siteOnly} onViewAll={viewAll} />
            <footer className="alerts__foot">{footer}</footer>
          </div>
        )
      )}
    </div>
  );
}
