import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePopover } from '@/shared/ui/usePopover';
import type { EntryRecord } from '@/contracts';
import { formatNumber } from '@/shared/lib/format';
import { FULL_DAY, formatRange, isFullDay, PRESETS, type TimeRange } from '@/shared/ui/TimeRangePicker';
import { draftToSpan, MAX_SPAN_DAYS, RangeCalendar, type Span, type SpanDraft } from '@/shared/ui/RangeCalendar';
import { addDays } from '@/shared/lib/time';
import { formatClockIn } from '@/shared/hooks/useNow';
import { localDate } from '../hooks/usePersonVisits';
import { SearchField } from '@/shared/ui/SearchField';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';

/* ══ Visitor log: search, filters, the filter tray ══════════════════
   The card header holds the search box and a Filters button; the button opens
   a tray from the right with every filter (time of day, security zone, status,
   gender) as a list with counts. Choices in the tray are a draft until "Show N
   visits" applies them; under the header, the applied filters show as chips
   that can be removed one by one. */

export type Zone = 'high' | 'medium' | 'low';
export type Status = 'inside' | 'left';
export type Gender = 'male' | 'female';

export interface LogFilters {
  /** Time of day within the selected day (when there is no span). */
  range: TimeRange;
  /** A custom period (may cross days): replaces the selected day and `range`. */
  span: Span | null;
  zones: Zone[];
  statuses: Status[];
  genders: Gender[];
}

export const NO_FILTERS: LogFilters = { range: FULL_DAY, span: null, zones: [], statuses: [], genders: [] };

const shortDay = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** "Dec 9, 16:30 → Dec 16, 17:29"; one day: "Dec 9, 16:30 – 18:00". */
export function formatSpan(span: Span, tz: string): string {
  const d = spanToDraft(span, tz);
  const end = d.endTime === '23:59' ? '24:00' : d.endTime;
  return d.startDate === d.endDate
    ? `${shortDay(d.startDate)}, ${d.startTime} – ${end}`
    : `${shortDay(d.startDate)}, ${d.startTime} → ${shortDay(d.endDate)}, ${end}`;
}
/** A span back into calendar days and times (an end at midnight is "23:59" the day before). */
export function spanToDraft(span: Span, tz: string): SpanDraft {
  const endAtMidnight = formatClockIn(span.toUtc, tz) === '00:00';
  return {
    startDate: localDate(span.fromUtc, tz),
    startTime: formatClockIn(span.fromUtc, tz),
    endDate: endAtMidnight ? addDays(localDate(span.toUtc, tz), -1) : localDate(span.toUtc, tz),
    endTime: endAtMidnight ? '23:59' : formatClockIn(span.toUtc, tz),
  };
}

const ZONES: { value: Zone; label: string }[] = [
  { value: 'high', label: 'High security' },
  { value: 'medium', label: 'Medium security' },
  { value: 'low', label: 'Low security' },
];
const STATUSES: { value: Status; label: string }[] = [
  { value: 'inside', label: 'Still inside' },
  { value: 'left', label: 'Left' },
];
const GENDERS: { value: Gender; label: string }[] = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
];

const formatHm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

type Facet = 'zones' | 'statuses' | 'genders';
const statusOf = (r: EntryRecord): Status => (r.exitUtc == null ? 'inside' : 'left');

/** Does a visit pass the zone, status and gender filters (leaving out `skip`)? */
export function matchesFilters(r: EntryRecord, f: LogFilters, skip?: Facet) {
  return (
    (skip === 'zones' || !f.zones.length || f.zones.includes(r.severity as Zone)) &&
    (skip === 'statuses' || !f.statuses.length || f.statuses.includes(statusOf(r))) &&
    (skip === 'genders' || !f.genders.length || f.genders.includes(r.gender as Gender))
  );
}

/** How many filters are on (the time range counts as one). */
export const activeCount = (f: LogFilters) => f.zones.length + f.statuses.length + f.genders.length + (f.span || !isFullDay(f.range) ? 1 : 0);

/* ── search ── */

interface LogSearchProps {
  query: string;
  onQuery: (q: string) => void;
}

export const LogSearch = forwardRef<HTMLInputElement, LogSearchProps>(function LogSearch({ query, onQuery }, inputRef) {
  // phones share the row with three buttons: a short placeholder that fits
  const isPhone = useMediaQuery('(max-width: 640px)');
  return <SearchField ref={inputRef} value={query} onChange={onQuery} label="Search visitors by name" placeholder={isPhone ? 'Search' : 'Search visitors'} shortcut="/" />;
});

/* ── the button that opens the tray ── */

export const FilterButton = forwardRef<HTMLButtonElement, { count: number; open: boolean; onClick: () => void }>(function FilterButton(
  { count, open, onClick },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`log-filterbtn ${count ? 'is-active' : ''}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={onClick}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M4 6h16M7 12h10M10 18h4" />
      </svg>
      {/* phones show the icon only; the label stays as the button's accessible name */}
      <span className="log-btn__label">Filters</span>
      {count > 0 && <span className="log-filterbtn__count">{count}</span>}
    </button>
  );
});

/* ── the tray ── */

interface FilterTrayProps {
  open: boolean;
  onClose: () => void;
  value: LogFilters;
  onApply: (f: LogFilters) => void;
  /** The visits in the applied time range that match the search (for counts), or null while loading. */
  records: EntryRecord[] | null;
  /** Where focus goes back to on close. */
  returnFocus: HTMLElement | null;
  /** The venue's timezone, its today, the day picked in the top bar, and its place name. */
  tz: string;
  today: string;
  date: string;
  place?: string;
}

export function FilterTray({ open, onClose, value, onApply, records, returnFocus, tz, today, date, place }: FilterTrayProps) {
  const [draft, setDraft] = useState(value);
  // Custom: a date + time range of its own (the presets are times on the selected day)
  const [custom, setCustom] = useState(false);
  const [spanDraft, setSpanDraft] = useState<SpanDraft>({ startDate: date, startTime: '00:00', endDate: date, endTime: '23:59' });
  const panelRef = useRef<HTMLDivElement>(null);

  // each opening starts from what is applied
  useEffect(() => {
    if (!open) return;
    setDraft(value);
    const isPreset = !value.span && PRESETS.some((p) => p.range.from === value.range.from && p.range.to === value.range.to);
    setCustom(!isPreset);
    setSpanDraft(
      value.span
        ? spanToDraft(value.span, tz)
        : {
            startDate: date,
            startTime: formatHm(value.range.from),
            endDate: date,
            endTime: value.range.to >= 1440 ? '23:59' : formatHm(value.range.to),
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // what Apply would set: with Custom, the span from the calendar
  const span = custom ? draftToSpan(spanDraft, tz) : null;
  const spanOk = !custom || (!!span && span.toUtc > span.fromUtc && span.toUtc - span.fromUtc <= MAX_SPAN_DAYS * 86_400_000);
  const final: LogFilters = custom ? { ...draft, range: FULL_DAY, span } : { ...draft, span: null };

  // Esc closes; focus moves in, and back to the button on close
  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      returnFocus?.focus({ preventScroll: true });
    };
  }, [open, onClose, returnFocus]);

  /* counts: only for the time range already loaded (a new range needs new data) */
  const sameRange = custom
    ? !!span && !!value.span && span.fromUtc === value.span.fromUtc && span.toUtc === value.span.toUtc
    : !value.span && draft.range.from === value.range.from && draft.range.to === value.range.to;
  const counted = sameRange ? records : null;
  const countOf = (facet: Facet, v: string) =>
    counted ? counted.filter((r) => matchesFilters(r, draft, facet) && (facet === 'zones' ? r.severity : facet === 'statuses' ? statusOf(r) : r.gender) === v).length : null;
  const total = useMemo(() => (counted ? counted.filter((r) => matchesFilters(r, draft)).length : null), [counted, draft]);
  const validRange = spanOk;

  const toggle = <T extends string>(facet: Facet, v: T) =>
    setDraft((d) => {
      const list = d[facet] as T[];
      return { ...d, [facet]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] };
    });

  if (!open) return null;

  return createPortal(
    <>
      <div className="tray__scrim" onClick={onClose} aria-hidden />
      <div ref={panelRef} className="tray" role="dialog" aria-modal="true" aria-labelledby="tray-title" tabIndex={-1}>
        <header className="tray__head">
          <h2 id="tray-title">Filters</h2>
          <button type="button" className="icon-btn icon-btn--sm icon-btn--ghost tray__close" aria-label="Close filters" onClick={onClose}>
            <span aria-hidden>×</span>
          </button>
        </header>

        <div className="tray__body">
          <TraySection title="Time">
            <div className="tray__chips">
              {PRESETS.map((p) => {
                const on = !custom && p.range.from === draft.range.from && p.range.to === draft.range.to;
                return (
                  <button
                    key={p.label}
                    type="button"
                    className="tray__chip"
                    aria-pressed={on}
                    onClick={() => {
                      setCustom(false);
                      setDraft((d) => ({ ...d, range: p.range }));
                    }}
                  >
                    {p.label}
                    {!isFullDay(p.range) && <small>{formatRange(p.range).replace(/:00/g, '')}</small>}
                  </button>
                );
              })}
              <button type="button" className="tray__chip" aria-pressed={custom} onClick={() => setCustom(true)}>
                Custom
              </button>
            </div>
            {custom && <RangeCalendar value={spanDraft} onChange={setSpanDraft} max={today} tz={tz} place={place} />}
          </TraySection>

          <TraySection title="Security zone">
            {ZONES.map((z) => (
              <CheckRow key={z.value} checked={draft.zones.includes(z.value)} onChange={() => toggle('zones', z.value)} count={countOf('zones', z.value)}>
                <i className={`level-dot level-dot--${z.value}`} aria-hidden />
                {z.label}
              </CheckRow>
            ))}
          </TraySection>

          <TraySection title="Status">
            {STATUSES.map((st) => (
              <CheckRow key={st.value} checked={draft.statuses.includes(st.value)} onChange={() => toggle('statuses', st.value)} count={countOf('statuses', st.value)}>
                <i className={`tray__dot tray__dot--${st.value}`} aria-hidden />
                {st.label}
              </CheckRow>
            ))}
          </TraySection>

          <TraySection title="Gender">
            {GENDERS.map((g) => (
              <CheckRow key={g.value} checked={draft.genders.includes(g.value)} onChange={() => toggle('genders', g.value)} count={countOf('genders', g.value)}>
                <i className={`tray__dot tray__dot--${g.value}`} aria-hidden />
                {g.label}
              </CheckRow>
            ))}
          </TraySection>
        </div>

        <footer className="tray__foot">
          <button
            type="button"
            className="tray__clear"
            onClick={() => {
              setDraft(NO_FILTERS);
              setCustom(false);
            }}
            disabled={!activeCount(final)}
          >
            Clear all
          </button>
          <button
            type="button"
            className="btn btn--primary tray__apply"
            disabled={!validRange}
            onClick={() => {
              onApply(final);
              onClose();
            }}
          >
            {total == null ? 'Show visits' : `Show ${formatNumber(total)} ${total === 1 ? 'visit' : 'visits'}`}
          </button>
        </footer>
      </div>
    </>,
    document.body,
  );
}

function TraySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="tray__section">
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

function CheckRow({ checked, onChange, count, children }: { checked: boolean; onChange: () => void; count: number | null; children: ReactNode }) {
  return (
    <label className={`tray__row ${checked ? 'is-checked' : ''}`}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="tray__label">{children}</span>
      <span className="tray__count">{count == null ? '' : formatNumber(count)}</span>
    </label>
  );
}

/* ── the applied filters, as removable chips (with Export on the right) ── */

interface ActiveFiltersProps {
  value: LogFilters;
  tz: string;
  onChange: (f: LogFilters) => void;
  children?: ReactNode;
}

export function ActiveFilters({ value, onChange, tz, children }: ActiveFiltersProps) {
  if (!activeCount(value)) return null;
  const chips: { key: string; label: ReactNode; remove: () => void }[] = [];
  if (value.span) chips.push({ key: 'span', label: formatSpan(value.span, tz), remove: () => onChange({ ...value, span: null }) });
  else if (!isFullDay(value.range)) chips.push({ key: 'range', label: formatRange(value.range), remove: () => onChange({ ...value, range: FULL_DAY }) });
  for (const z of value.zones)
    chips.push({
      key: `z-${z}`,
      label: (
        <>
          <i className={`level-dot level-dot--${z}`} aria-hidden /> {ZONES.find((x) => x.value === z)!.label}
        </>
      ),
      remove: () => onChange({ ...value, zones: value.zones.filter((x) => x !== z) }),
    });
  for (const st of value.statuses)
    chips.push({ key: `s-${st}`, label: STATUSES.find((x) => x.value === st)!.label, remove: () => onChange({ ...value, statuses: value.statuses.filter((x) => x !== st) }) });
  for (const g of value.genders)
    chips.push({ key: `g-${g}`, label: GENDERS.find((x) => x.value === g)!.label, remove: () => onChange({ ...value, genders: value.genders.filter((x) => x !== g) }) });

  return (
    <div className="log-active">
      <div className="log-active__chips">
        {chips.length ? (
          <>
            {chips.map((c) => (
              <span key={c.key} className="log-active__chip">
                {c.label}
                <button type="button" aria-label="Remove filter" onClick={c.remove}>
                  ×
                </button>
              </span>
            ))}
            <button type="button" className="log-active__clear" onClick={() => onChange(NO_FILTERS)}>
              Clear all
            </button>
          </>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/* ── Export: one button, a menu of formats ── */

export type ExportFormat = 'csv' | 'xlsx';
const FORMATS: { value: ExportFormat; label: string; note: string }[] = [
  { value: 'xlsx', label: 'Excel workbook', note: '.xlsx · for Excel, Numbers, Sheets' },
  { value: 'csv', label: 'CSV file', note: '.csv · opens anywhere' },
];

interface ExportMenuProps {
  onExport: (format: ExportFormat) => void;
  busy: boolean;
  disabled: boolean;
  /** What gets exported, for the menu's note, e.g. "4,551 visits". */
  what?: string;
}

export function ExportMenu({ onExport, busy, disabled, what }: ExportMenuProps) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover<HTMLButtonElement>();
  return (
    <div className="exportmenu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="log-filterbtn exportmenu__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || busy}
        title={disabled ? 'Nothing to export' : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        {busy ? (
          <span className="spinner spinner--sm" aria-hidden />
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 3v12" />
            <path d="m7 10 5 5 5-5" />
            <path d="M5 21h14" />
          </svg>
        )}
        <span className="log-btn__label">{busy ? 'Exporting…' : 'Export'}</span>
      </button>
      {open && (
        <div className="popover popover--end exportmenu__panel" role="menu" aria-label="Export as">
          <p className="exportmenu__head">Export {what ?? 'what is shown'}</p>
          {FORMATS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="menuitem"
              className="exportmenu__item"
              onClick={() => {
                close();
                onExport(f.value);
              }}
            >
              <span className={`exportmenu__icon exportmenu__icon--${f.value}`} aria-hidden>
                {f.value === 'xlsx' ? 'XLS' : 'CSV'}
              </span>
              <span className="exportmenu__text">
                <b>{f.label}</b>
                <small>{f.note}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
