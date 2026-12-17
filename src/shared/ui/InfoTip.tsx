import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { mouseOnly } from '@/shared/lib/pointer';

interface InfoTipProps {
  /** Accessible name of the "?" button, e.g. "What are security zones?". */
  label: string;
  /** The explanation shown in the tooltip. */
  children: ReactNode;
  /** Preferred side; it slides as needed to stay on screen. */
  align?: 'start' | 'end';
  /** Which side it opens on — "top" when there is no room below (e.g. at a card's foot). */
  placement?: 'top' | 'bottom';
}

/**
 * A small "?" that explains something in place. The tooltip opens on hover
 * or keyboard focus, is announced to screen readers as the button's
 * description (aria-describedby), and Esc closes it.
 *
 * The tooltip is rendered at the top of the page (a portal into <body>) with
 * fixed coordinates, so no card can clip it (the Live Occupancy card hides its
 * overflow) and nothing can paint over it.
 */
export function InfoTip({ label, children, align = 'start', placement = 'bottom' }: InfoTipProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const hostRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);

  // Place it on the preferred side of the "?", then slide it to fit: inside its
  // own card when the card is wide enough (inset so it never sits flush on an
  // edge), otherwise inside the screen; it narrows to fit on very small screens.
  // Vertically it opens on the other side when the preferred one would run off
  // the screen but the other has room.
  const place = useCallback(() => {
    const tip = tipRef.current;
    const host = hostRef.current;
    if (!tip || !host) return;
    const h = host.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = 16;
    let right = vw - 16;
    tip.style.maxWidth = `${right - left}px`;
    const w = tip.getBoundingClientRect().width;
    const card = host.closest('.card');
    if (card) {
      const r = card.getBoundingClientRect();
      // only keep to the card when the tooltip fits in it
      if (r.width - 24 >= w) {
        left = Math.max(left, r.left + 12);
        right = Math.min(right, r.right - 12);
      }
    }
    const preferred = align === 'start' ? h.left - 8 : h.right + 8 - w;
    tip.style.left = `${Math.round(Math.min(Math.max(preferred, left), right - w))}px`;

    const th = tip.getBoundingClientRect().height;
    const roomBelow = vh - h.bottom - 8;
    const roomAbove = h.top - 8;
    let side = placement;
    if (side === 'bottom' && th > roomBelow && roomAbove > roomBelow) side = 'top';
    if (side === 'top' && th > roomAbove && roomBelow > roomAbove) side = 'bottom';
    tip.dataset.place = side;
    tip.style.top = `${Math.round(side === 'bottom' ? h.bottom + 8 : h.top - 8 - th)}px`;
  }, [align, placement]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // follow the "?" while the page scrolls or resizes
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    // a tap anywhere else closes it (on iOS a tapped button never takes focus, so blur can't)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!hostRef.current?.contains(t) && !tipRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <span ref={hostRef} className="infotip" onPointerEnter={mouseOnly(() => setOpen(true))} onPointerLeave={mouseOnly(() => setOpen(false))}>
      <button
        type="button"
        className="infotip__btn"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        // keyboard focus opens it; a tap also focuses, but its click does the toggling
        onFocus={() => document.documentElement.dataset.input === 'keyboard' && setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
      >
        ?
      </button>
      {createPortal(
        <span ref={tipRef} id={id} role="tooltip" className={`infotip__tip ${open ? 'is-open' : ''}`} data-place={placement}>
          {children}
        </span>,
        document.body,
      )}
    </span>
  );
}
