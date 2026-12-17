import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshCWIcon, type AnimatedIcon } from '@/shared/icons/animated';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';
import { InfoTip } from './InfoTip';
import { EmptyState, ErrorState, SkeletonBlock, SkeletonChart } from './StateViews';
import { mouseOnly } from '@/shared/lib/pointer';
import { ExpandButton, FocusDialog } from './FocusDialog';
import { useFocusMorph } from './useFocusMorph';
import { useMovableContent } from './useMovableContent';
import { CardExpandedContext } from './card-expanded';
import { createPortal } from 'react-dom';

interface CardProps {
  title: string;
  /** An animated icon component (lucide-animated); it plays while the card is hovered. */
  icon?: AnimatedIcon;
  /** An explanation behind a "?" beside the title: { label, content }. */
  info?: { label: string; content: ReactNode };
  /** Small secondary line under the title. */
  subtitle?: ReactNode;
  /** Extra controls in the header (segmented control, badges…). */
  actions?: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  className?: string;
  /** Adds an expand button: the card opens on its own, large and live, with its explanation. */
  expandable?: boolean;
  /** Extra explanation for the expanded view, after the info text. */
  about?: ReactNode;
  children: ReactNode;
}

/** Dashboard card: icon tile + title header, optional per-card refresh. */
export function Card({ title, icon: Icon, info, subtitle, actions, onRefresh, refreshing, className = '', expandable, about, children }: CardProps) {
  const cardIcon = useIconAnimation();
  const refreshIcon = useIconAnimation();
  const sectionRef = useRef<HTMLElement>(null);
  // expanded: the content moves into a focus dialog; the card keeps its place (and height) in the grid
  const { open: expanded, expand, collapse, cardStyle } = useFocusMorph<{ height: number }>();
  // the content is built once and moved into the dialog and back, never rebuilt:
  // no refetching or reloading when the card opens or closes
  const { host, place } = useMovableContent();
  const content = createPortal(<CardExpandedContext.Provider value={!!expanded}>{children}</CardExpandedContext.Provider>, host);
  // when the view closes, focus goes back to this card's expand button
  const refocus = useRef(false);
  useEffect(() => {
    if (expanded || !refocus.current) return;
    refocus.current = false;
    sectionRef.current?.querySelector<HTMLElement>('.card__expand')?.focus();
  }, [expanded]);

  /* Refresh always keeps the top-right corner. When the other controls don't
     fit beside the title (narrow cards, phones), they move to a row of their
     own under it, instead of everything wrapping and taking refresh along.
     "Fit" uses natural widths: the full title, the controls, refresh, gaps. */
  const headRef = useRef<HTMLElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const head = headRef.current;
    const acts = actionsRef.current;
    if (!head || !acts) return;
    const natural = (el: Element | null) => {
      if (!el) return 0;
      const kids = [...el.children] as HTMLElement[];
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      return kids.reduce((w, k) => w + Math.max(k.offsetWidth, k.scrollWidth), 0) + gap * Math.max(0, kids.length - 1);
    };
    const measure = () => {
      const gap = parseFloat(getComputedStyle(head).columnGap) || 0;
      const icon = (head.querySelector('.card__icon') as HTMLElement | null)?.offsetWidth ?? 0;
      const refresh =
        ((head.querySelector('.card__refresh') as HTMLElement | null)?.offsetWidth ?? 0) +
        ((head.querySelector('.card__expand') as HTMLElement | null)?.offsetWidth ?? 0);
      // titles may wrap when tight: measure them on one line, as they'd like to be
      head.classList.add('is-measuring');
      const titles = natural(head.querySelector('.card__title-row'));
      head.classList.remove('is-measuring');
      const parts = [icon, titles, natural(acts), refresh].filter((w) => w > 0);
      const need = parts.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
      setStacked(need > head.clientWidth + 0.5);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(head);
    ro.observe(acts);
    return () => ro.disconnect();
  }, [actions, title, expanded]);

  const refreshButton = onRefresh && (
    <button
      type="button"
      className="icon-btn icon-btn--ghost card__refresh"
      aria-label={`Refresh ${title}`}
      title="Refresh"
      onClick={() => {
        refreshIcon.start();
        onRefresh();
      }}
      disabled={refreshing}
      {...refreshIcon.trigger}
    >
      <RefreshCWIcon ref={refreshIcon.ref} size={16} className={`aicon ${refreshing ? 'spin' : ''}`} />
    </button>
  );

  // the open state: the card's placeholder and the dialog (the content moves in)
  const open = expanded && (
    <>
        {/* holds the card's place in the grid while it is open on its own */}
        <section ref={sectionRef} className={`card card--away ${className}`} aria-label={`${title} (open in full view)`} style={{ minHeight: expanded.height }}>
          <header className="card__head">
            {Icon && (
              <span className="card__icon">
                <Icon size={18} />
              </span>
            )}
            <div className="card__titles">
              <h3 className="card__title">{title}</h3>
              {subtitle && <p className="card__subtitle">{subtitle}</p>}
            </div>
          </header>
          <p className="card__away-note">Open in full view</p>
        </section>
        <FocusDialog
          title={title}
          subtitle={subtitle}
          icon={
            Icon && (
              <span className="card__icon">
                <Icon size={18} />
              </span>
            )
          }
          actions={actions}
          tools={refreshButton}
          about={
            (info || about) && (
              <>
                {info?.content}
                {about}
              </>
            )
          }
          bodyClassName={className}
          bodyRef={place}
          onClose={() => {
            refocus.current = true;
            collapse();
          }}
        />
    </>
  );

  const card = (
    <section ref={sectionRef} className={`card ${className}`} style={cardStyle} aria-label={title} onPointerEnter={cardIcon.start} onPointerLeave={mouseOnly(cardIcon.stop)}>
      <header ref={headRef} className="card__head" data-stacked={stacked || undefined}>
        {Icon && (
          <span className="card__icon">
            <Icon {...cardIcon.icon} size={18} />
          </span>
        )}
        <div className="card__titles">
          <div className="card__title-row">
            <h3 className="card__title" title={title}>{title}</h3>
            {info && <InfoTip label={info.label}>{info.content}</InfoTip>}
          </div>
          {subtitle && <p className="card__subtitle" title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</p>}
        </div>
        {actions && (
          <div ref={actionsRef} className="card__actions">
            {actions}
          </div>
        )}
        {expandable && <ExpandButton title={title} onClick={() => expand({ height: sectionRef.current?.offsetHeight ?? 0 }, sectionRef.current)} />}
        {refreshButton}
      </header>
      <div ref={place} className="card__slot" />
    </section>
  );

  // the content keeps one place in the tree whichever is showing, so it is never rebuilt
  return (
    <>
      {open || card}
      {content}
    </>
  );
}

interface CardStateProps {
  loading: boolean;
  error: string | null;
  empty?: boolean;
  emptyText?: string;
  onRetry?: () => void;
  minHeight?: number;
  /** What to show while loading: a placeholder in the shape of the content. */
  skeleton?: ReactNode;
  children: ReactNode;
}

/** Shows loading / error / empty states in place of a card's content. */
export function CardState({ loading, error, empty, emptyText = 'No data for this day.', onRetry, minHeight = 200, skeleton, children }: CardStateProps) {
  if (loading)
    return (
      <SkeletonBlock className="card__skeleton" style={{ minHeight }}>
        {skeleton ?? <SkeletonChart height={Math.max(120, minHeight - 30)} />}
      </SkeletonBlock>
    );
  if (error) return <div className="card__state" style={{ minHeight }}><ErrorState message={error} onRetry={onRetry} /></div>;
  if (empty) return <div className="card__state" style={{ minHeight }}><EmptyState>{emptyText}</EmptyState></div>;
  return <>{children}</>;
}
