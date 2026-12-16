import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { EntryRecord } from '@/contracts';
import { capitalize, formatDuration, zoneShortName } from '@/shared/lib/format';
import { formatClockIn } from '@/shared/hooks/useNow';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { CheckIcon } from '@/shared/icons/animated';
import { VisitHistory } from './VisitHistory';

/* ══ Visit details ══════════════════════════════════════════════════
   What one visit was: who, where, when, how long, and a glance at the person's
   last 7 days with a link to their full history (VisitHistory). Opens from a timeline bar or a list row:
   anchored under it on wide screens, as a bottom sheet on phones. Esc, the
   close button or a click outside closes it, and focus goes back to the bar. */

interface VisitDetailsProps {
  record: EntryRecord;
  siteId: string;
  siteName: string;
  tz: string;
  now: number;
  /** The element it opened from: placed under it, focus returns to it. */
  anchor: HTMLElement;
  /** The positioned box to place it in (the timeline). */
  container: HTMLElement;
  onClose: () => void;
  /** Which of this person's visits in the window it is, e.g. 3 of 7. */
  visitNumber?: { n: number; of: number };
}

const initial = (name: string) => name.replace(/^(Mr|Mrs|Ms|Miss|Dr)\.?\s+/i, '')[0] ?? '?';
const WIDTH = 320;
const GAP = 8;

export function VisitDetails({ record: r, siteId, siteName, tz, now, anchor, container, onClose, visitNumber }: VisitDetailsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const sheet = useMediaQuery('(max-width: 640px)');
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const inside = r.exitUtc == null;

  /* under the bar, kept inside the timeline; above it if there is no room below */
  useLayoutEffect(() => {
    if (sheet) return;
    const place = () => {
      const c = container.getBoundingClientRect();
      const a = anchor.getBoundingClientRect();
      const h = ref.current?.offsetHeight ?? 260;
      const left = Math.min(Math.max(a.left - c.left, 12), c.width - WIDTH - 12);
      const below = a.bottom - c.top + GAP;
      const fitsBelow = a.bottom + GAP + h <= window.innerHeight - 12;
      // whichever side, keep it on screen
      const vpTop = c.top + (fitsBelow ? below : a.top - c.top - GAP - h);
      const clamped = Math.max(16, Math.min(vpTop, window.innerHeight - 16 - h));
      setPos({ left, top: clamped - c.top });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor, container, sheet, r]);

  /* focus in on open, back to the bar on close; Esc and outside clicks close */
  useEffect(() => {
    // no scroll: it opens beside what was clicked, and focusing it before it
    // has been placed would otherwise jump the page to where it started
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    // a list row counts as inside: clicking that row again toggles it
    // closed (via the row's own handler) rather than closing and reopening
    const owner = anchor.closest('tr') ?? anchor;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !owner.contains(t)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      // only if focus is still ours: a click elsewhere keeps its own focus
      if (!document.activeElement || ref.current?.contains(document.activeElement) || document.activeElement === document.body) anchor.focus({ preventScroll: true });
    };
  }, [anchor, onClose]);

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(r.personId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the id stays visible and selectable */
    }
  };

  const minutes = inside ? Math.max(0, (now - r.entryUtc) / 60_000) : r.dwellMinutes;
  const dateOf = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: tz });

  return (
    <>
      {sheet && <div className="vd__scrim" aria-hidden onClick={onClose} />}
      <div
        ref={ref}
        className={`vd ${sheet ? 'vd--sheet' : ''}`}
        role="dialog"
        aria-modal={sheet || undefined}
        aria-labelledby={titleId}
        tabIndex={-1}
        // opacity, not visibility, while it is measured: a hidden box can't take focus
        style={sheet ? undefined : { left: pos?.left ?? 0, top: pos?.top ?? 0, width: WIDTH, opacity: pos ? undefined : 0 }}
      >
        <div className="vd__head">
          <span className={`avatar avatar--${r.gender}`} aria-hidden>
            {initial(r.personName)}
          </span>
          <div className="vd__who">
            <h4 id={titleId}>{r.personName}</h4>
            <span className={`chip chip--static chip--${r.gender}`}>{capitalize(r.gender)}</span>
          </div>
          <button type="button" className="icon-btn icon-btn--sm icon-btn--ghost vd__close" aria-label="Close visit details" onClick={onClose}>
            <span aria-hidden>×</span>
          </button>
        </div>

        <div className={`vd__status ${inside ? 'is-inside' : ''}`}>
          {inside ? (
            <>
              <span className="status__dot" aria-hidden /> Inside now · {formatDuration(minutes)} so far
            </>
          ) : (
            <>Visit ended · {formatDuration(minutes)}</>
          )}
        </div>

        {visitNumber && visitNumber.of > 1 && (
          <p className="vd__nth">
            Visit {visitNumber.n} of {visitNumber.of} in this period
          </p>
        )}

        <dl className="vd__facts">
          <div>
            <dt>Zone</dt>
            <dd>
              <span className={`level-dot level-dot--${r.severity}`} aria-hidden /> {zoneShortName(r.zoneName, siteName)} ·{' '}
              {capitalize(r.severity)} security
            </dd>
          </div>
          <div>
            <dt>Entered</dt>
            <dd>
              {formatClockIn(r.entryUtc, tz, true)} <span className="muted">· {dateOf(r.entryUtc)}</span>
            </dd>
          </div>
          <div>
            <dt>Left</dt>
            <dd>{inside ? <span className="muted">Still inside</span> : <>{formatClockIn(r.exitUtc!, tz, true)}</>}</dd>
          </div>
          <div>
            <dt>Person ID</dt>
            <dd className="vd__id">
              <code title={r.personId}>{r.personId.slice(0, 8)}…</code>
              <button type="button" className="vd__copy" onClick={copyId} aria-label="Copy person ID">
                {copied ? (
                  <>
                    <CheckIcon size={12} /> Copied
                  </>
                ) : (
                  'Copy'
                )}
              </button>
            </dd>
          </div>
        </dl>

        <VisitHistory record={r} siteId={siteId} tz={tz} now={now} />
      </div>
    </>
  );
}
