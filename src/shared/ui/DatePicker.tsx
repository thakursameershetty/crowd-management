import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { addDays } from '@/shared/lib/time';
import { formatDayLabel, formatShortDate, gmtOffset } from '@/shared/lib/format';
import { formatClockIn, useNow } from '@/shared/hooks/useNow';
import { CalendarDaysIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon } from '@/shared/icons/animated';
import { AnimatedIconButton } from '@/shared/icons/AnimatedIconButton';
import { triggerAll, useIconAnimation } from '@/shared/icons/useIconAnimation';
import { usePopover } from './usePopover';

interface DatePickerProps {
  /** Selected day, YYYY-MM-DD. */
  value: string;
  onChange: (date: string) => void;
  /** Latest selectable day (inclusive), YYYY-MM-DD. */
  max: string;
  /** "Today" in the relevant timezone, YYYY-MM-DD. */
  today: string;
  /** Timezone whose local time is shown (the venue's), e.g. "Asia/Dubai". */
  timezone: string;
  /** Place name for the clock, e.g. "Dubai". */
  placeLabel?: string;
  align?: 'start' | 'end';
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

const monthOf = (date: string) => date.slice(0, 7); // YYYY-MM
function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
const monthTitle = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const longLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Day cells for a month view, Monday first, padded with nulls. */
function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** Calendar date picker with previous/next-day steppers and quick picks. */
export function DatePicker({ value, onChange, max, today, timezone, placeLabel, align = 'end' }: DatePickerProps) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover<HTMLButtonElement>();
  const [view, setView] = useState(monthOf(value));
  const [focused, setFocused] = useState(value);
  const gridRef = useRef<HTMLDivElement>(null);
  // Venue-local clock: ticks every second while the calendar is open, every minute otherwise.
  const now = useNow(open ? 1000 : 60_000);
  const isToday = value === today;
  const calendarIcon = useIconAnimation();
  const clockIcon = useIconAnimation();
  const chevronIcon = useIconAnimation();

  // Move keyboard focus to the focused day while the calendar is open.
  useEffect(() => {
    if (open) gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [open, focused, view]);

  const openCalendar = () => {
    setView(monthOf(value));
    setFocused(value);
    setOpen(true);
  };

  const pick = (date: string) => {
    if (date > max) return;
    onChange(date);
    close();
  };

  const moveFocus = (date: string) => {
    const next = date > max ? max : date;
    setFocused(next);
    setView(monthOf(next));
  };

  const onGridKey = (e: KeyboardEvent) => {
    const steps: Record<string, () => string> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      PageUp: () => `${shiftMonth(monthOf(focused), -1)}-${focused.slice(8)}`,
      PageDown: () => `${shiftMonth(monthOf(focused), 1)}-${focused.slice(8)}`,
    };
    if (steps[e.key]) {
      e.preventDefault();
      const next = steps[e.key]();
      // Guard against invalid dates like 2026-02-31 from PageUp/PageDown.
      moveFocus(Number.isNaN(Date.parse(next)) ? focused : new Date(`${next}T00:00:00Z`).toISOString().slice(0, 10));
    }
  };

  const yesterday = addDays(today, -1);
  const quick = [
    { label: 'Today', date: today },
    { label: 'Yesterday', date: yesterday },
    { label: 'Last week', date: addDays(value, -7) },
  ];

  return (
    <div className="datepicker" ref={rootRef}>
      <div className="datepicker__group">
        <AnimatedIconButton
          icon={ChevronLeftIcon}
          size={16}
          className="datepicker__step"
          aria-label="Previous day"
          onClick={() => onChange(addDays(value, -1))}
        />
        <button
          ref={triggerRef}
          type="button"
          className="datepicker__trigger"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`Date: ${longLabel(value)}`}
          onClick={() => (open ? close(false) : openCalendar())}
          {...triggerAll(calendarIcon, chevronIcon)}
        >
          <CalendarDaysIcon {...calendarIcon.icon} size={18} />
          <span>{formatDayLabel(value, today)}</span>
          {isToday && (
            <time className="datepicker__clock" title={`Local time at the venue (${gmtOffset(timezone, now)})`}>
              {formatClockIn(now, timezone)}
            </time>
          )}
          <ChevronDownIcon ref={chevronIcon.ref} size={16} className={`aicon select__chevron ${open ? 'is-open' : ''}`} />
        </button>
        <AnimatedIconButton
          icon={ChevronRightIcon}
          size={16}
          className="datepicker__step"
          aria-label="Next day"
          onClick={() => onChange(addDays(value, 1))}
          disabled={value >= max}
        />
      </div>

      {open && (
        <div className={`popover popover--${align} calendar`} role="dialog" aria-label="Choose a date">
          <div className="calendar__now" {...clockIcon.trigger}>
            <span className="calendar__now-icon" aria-hidden>
              <ClockIcon {...clockIcon.icon} size={18} />
            </span>
            <div className="calendar__now-text">
              <span className="calendar__now-label">Venue time</span>
              <span className="calendar__now-meta" title={`${placeLabel ? `${placeLabel} · ` : ''}${formatShortDate(today)} · ${gmtOffset(timezone, now)}`}>
                {[placeLabel, gmtOffset(timezone, now)].filter(Boolean).join(' · ')}
              </span>
            </div>
            <time className="calendar__now-time" aria-live="off">
              {formatClockIn(now, timezone, true)}
            </time>
          </div>

          <header className="calendar__head">
            <AnimatedIconButton
              icon={ChevronLeftIcon}
              size={16}
              className="icon-btn icon-btn--sm"
              aria-label="Previous month"
              onClick={() => setView(shiftMonth(view, -1))}
            />
            <strong aria-live="polite">{monthTitle(view)}</strong>
            <AnimatedIconButton
              icon={ChevronRightIcon}
              size={16}
              className="icon-btn icon-btn--sm"
              aria-label="Next month"
              onClick={() => setView(shiftMonth(view, 1))}
              disabled={view >= monthOf(max)}
            />
          </header>

          <div className="calendar__grid" role="grid" ref={gridRef} onKeyDown={onGridKey}>
            {WEEKDAYS.map((d) => (
              <span key={d} className="calendar__weekday" role="columnheader">
                {d}
              </span>
            ))}
            {monthGrid(view).map((date, i) =>
              date ? (
                <button
                  key={date}
                  type="button"
                  role="gridcell"
                  data-date={date}
                  tabIndex={date === focused ? 0 : -1}
                  disabled={date > max}
                  aria-selected={date === value}
                  aria-label={longLabel(date)}
                  className={`calendar__day ${date === value ? 'is-selected' : ''} ${date === today ? 'is-today' : ''}`}
                  onClick={() => pick(date)}
                >
                  {Number(date.slice(8))}
                </button>
              ) : (
                <span key={`pad-${i}`} />
              ),
            )}
          </div>

          <footer className="calendar__foot">
            {quick.map((q) => (
              <button
                key={q.label}
                type="button"
                className={`chip ${q.date === value ? 'is-active' : ''}`}
                onClick={() => pick(q.date)}
                disabled={q.date > max}
              >
                {q.label}
              </button>
            ))}
          </footer>
        </div>
      )}
    </div>
  );
}
