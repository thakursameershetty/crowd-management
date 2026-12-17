import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CardExpandedContext } from './card-expanded';
import { canMorph, MORPH_NAME } from './useFocusMorph';

interface FocusDialogProps {
  title: string;
  /** Leading icon tile (already rendered). */
  icon?: ReactNode;
  subtitle?: ReactNode;
  /** The card's own controls (view switches, pickers). */
  actions?: ReactNode;
  /** Buttons before close, e.g. refresh. */
  tools?: ReactNode;
  /** "About this card": what it shows and how it's measured. */
  about?: ReactNode;
  /** The card's own class, so styles scoped to it (container queries…) still apply. */
  bodyClassName?: string;
  /** Receives the body element, for content moved in rather than rendered here (useMovableContent). */
  bodyRef?: (el: HTMLDivElement | null) => void;
  onClose: () => void;
  children?: ReactNode;
}

/**
 * A card on its own: the page dims, the card's live content shows large with
 * its controls, and an "About" section explains it. A centred modal on larger
 * screens, full screen on phones. Escape or the close button closes it, and
 * focus goes back to the expand button. Rendered into <body>.
 */
export function FocusDialog({ title, icon, subtitle, actions, tools, about, bodyClassName = '', bodyRef, onClose, children }: FocusDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // the header's height, as --focus-head-h, so content can stick right under it (table headings)
  const [head, setHead] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!head || !ref.current) return;
    const dialog = ref.current;
    const set = () => dialog.style.setProperty('--focus-head-h', `${head.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(head);
    return () => ro.disconnect();
  }, [head]);
  // the morph does the entrance; without it, the dialog's own pop-in animation
  const [morph] = useState(canMorph);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    // on window: an open picker inside closes on Escape at the document and stops it
    // there, so one Escape closes the picker, the next closes this
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
  }, []);

  return createPortal(
    <>
      {/* named for the morph (useFocusMorph): the dialog is where the card grows to */}
      {/* the dim layer is part of the page, which cross-fades under the morphing card */}
      <div className={`focus__scrim ${morph ? 'focus--morph' : ''}`} onClick={onClose} aria-hidden />
      <div ref={ref} className={`focus ${morph ? 'focus--morph' : ''}`} style={{ viewTransitionName: MORPH_NAME }} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <header ref={setHead} className="focus__head">
          {icon}
          <div className="focus__titles">
            <h2 id={titleId} className="focus__title">{title}</h2>
            {subtitle && <p className="focus__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="focus__actions">{actions}</div>}
          {tools}
          <button type="button" className="icon-btn icon-btn--ghost focus__close" onClick={onClose} aria-label={`Close ${title}`} title="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>
        <div ref={bodyRef} className={`focus__body ${bodyClassName}`}>
          <CardExpandedContext.Provider value>{children}</CardExpandedContext.Provider>
        </div>
        {about && (
          <section className="focus__about" aria-label="About this card">
            <h3>About this card</h3>
            <div className="focus__about-text">{about}</div>
          </section>
        )}
      </div>
    </>,
    document.body,
  );
}

/** The expand button for a card's header. */
export function ExpandButton({ title, onClick, className = '' }: { title: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`icon-btn icon-btn--ghost card__expand ${className}`} onClick={onClick} aria-label={`Expand ${title}`} title="Expand" aria-haspopup="dialog">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
      </svg>
    </button>
  );
}
