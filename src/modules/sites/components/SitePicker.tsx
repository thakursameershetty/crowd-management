import { useRef, useState, type KeyboardEvent } from 'react';
import type { Site } from '@/contracts';
import { gmtOffset } from '@/shared/lib/format';
import { ChevronDownIcon, MapPinIcon } from '@/shared/icons/animated';
import { Check, ChevronRight } from 'lucide-react';
import { triggerAll, useIconAnimation } from '@/shared/icons/useIconAnimation';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { Sheet } from '@/shared/ui/Sheet';
import { usePopover } from '@/shared/ui/usePopover';
import { useSite } from '../context/SiteContext';
import { venueOf } from '../lib/venue';
import { createElement } from 'react';


/** The site list as cards: the current site is ticked, every other one shows a chevron. */
function SiteList({ sites, value, onPick }: { sites: Site[]; value: string; onPick: (siteId: string) => void }) {
  const listRef = useRef<HTMLUListElement>(null);

  // Up/Down move between sites, Home/End jump to the ends.
  const onKey = (e: KeyboardEvent) => {
    const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('.site-card') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };

  return (
    <ul ref={listRef} className="site-list" onKeyDown={onKey} aria-label="Sites">
      {sites.map((s) => {
        const current = s.siteId === value;
        // an icon for the kind of place (mall, airport, station…), its colour by kind too
        const venue = venueOf(s.name);
        return (
          <li key={s.siteId}>
            <button
              type="button"
              className={`site-card ${current ? 'is-current' : ''}`}
              aria-current={current || undefined}
              onClick={() => onPick(s.siteId)}
              // focus lands on the current site when the list opens
              autoFocus={current}
            >
              <span className={`site-card__avatar site-card__avatar--${venue.kind}`} aria-hidden>
                {createElement(venue.icon, { size: 22, strokeWidth: 1.75 })}
              </span>
              <span className="site-card__text">
                <strong>{s.name}</strong>
                <small>
                  {venue.label} · {s.city}, {s.country}
                  {/* phones: no room for the offset, so it isn't cut off mid-word */}
                  <span className="site-card__tz"> · {gmtOffset(s.timezone)}</span>
                </small>
              </span>
              <span className="site-card__end" aria-hidden>
                {/* plain icons, drawn centred in their 24px box: a bold tick for the current site */}
                {current ? <Check size={16} strokeWidth={3} /> : <ChevronRight size={16} strokeWidth={2.25} />}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The site switcher in the top bar. Phones get a bottom sheet ("Change site"),
 * larger screens a popover; both show the same card list.
 */
export function SitePicker() {
  const { sites, site, setSiteId } = useSite();
  // popover (larger screens) and sheet (phones) keep separate state: the sheet
  // lives in <body>, so the popover's "click outside closes" would fire inside it
  const { open: popOpen, setOpen: setPopOpen, close: closePop, rootRef, triggerRef } = usePopover<HTMLButtonElement>();
  const [sheetOpen, setSheetOpen] = useState(false);
  const isPhone = useMediaQuery('(max-width: 640px)');
  const open = isPhone ? sheetOpen : popOpen;
  const pin = useIconAnimation();
  const chevron = useIconAnimation();
  if (!site) return null;

  const pick = (siteId: string) => {
    setSiteId(siteId);
    if (isPhone) setSheetOpen(false);
    else closePop();
  };
  const list = <SiteList sites={sites} value={site.siteId} onPick={pick} />;

  return (
    <div className="select sitepicker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="select__trigger sitepicker__trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Site: ${site.name}. Change site`}
        onClick={() => (isPhone ? setSheetOpen(true) : setPopOpen(!popOpen))}
        {...triggerAll(pin, chevron)}
      >
        <span className="select__icon">
          <MapPinIcon {...pin.icon} size={18} />
        </span>
        <span className="select__value">{site.name}</span>
        <ChevronDownIcon ref={chevron.ref} size={16} className={`aicon select__chevron ${open ? 'is-open' : ''}`} />
      </button>

      {isPhone ? (
        <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Change site">
          {list}
        </Sheet>
      ) : (
        popOpen && (
          <div className="popover popover--start sitepicker__panel" role="dialog" aria-label="Change site">
            <p className="sitepicker__head">
              Your sites <span>{sites.length}</span>
            </p>
            {list}
          </div>
        )
      )}
    </div>
  );
}
