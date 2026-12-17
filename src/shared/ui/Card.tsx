import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshCWIcon, type AnimatedIcon } from '@/shared/icons/animated';
import { useIconAnimation } from '@/shared/icons/useIconAnimation';
import { InfoTip } from './InfoTip';
import { EmptyState, ErrorState, SkeletonBlock, SkeletonChart } from './StateViews';
import { mouseOnly } from '@/shared/lib/pointer';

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
  children: ReactNode;
}

/** Dashboard card: icon tile + title header, optional per-card refresh. */
export function Card({ title, icon: Icon, info, subtitle, actions, onRefresh, refreshing, className = '', children }: CardProps) {
  const cardIcon = useIconAnimation();
  const refreshIcon = useIconAnimation();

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
      const refresh = (head.querySelector('.card__refresh') as HTMLElement | null)?.offsetWidth ?? 0;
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
  }, [actions, title]);

  return (
    <section className={`card ${className}`} aria-label={title} onPointerEnter={cardIcon.start} onPointerLeave={mouseOnly(cardIcon.stop)}>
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
        {onRefresh && (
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
          )}
      </header>
      {children}
    </section>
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
