import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Controls beside the title, before the close button (e.g. a switch). */
  headerExtra?: ReactNode;
  /** Pinned under the scrolling body (e.g. "View all"). */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * Bottom sheet for phones: slides up over a scrim, closes on the scrim, the
 * close button or Escape, keeps the page from scrolling behind it and gives
 * focus back to whatever opened it. Rendered into <body> so no ancestor's
 * transform or backdrop-filter can trap its fixed position.
 */
export function Sheet({ open, onClose, title, headerExtra, footer, className = '', children }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // the latest onClose, so a new function each render doesn't re-run the effect
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <>
      <div className="sheet__scrim" onClick={onClose} aria-hidden />
      <div ref={panelRef} className={`sheet ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <span className="sheet__grip" aria-hidden />
        <header className="sheet__head">
          <h2 id={titleId} className="sheet__title">{title}</h2>
          {headerExtra}
          <button type="button" className="sheet__close" onClick={onClose} aria-label="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>
        <div className="sheet__body">{children}</div>
        {footer && <footer className="sheet__foot">{footer}</footer>}
      </div>
    </>,
    document.body,
  );
}
