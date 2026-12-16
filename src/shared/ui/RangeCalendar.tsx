import { useState } from 'react';
import { gmtOffset } from '@/shared/lib/format';
import { addDays, zonedMidnight } from '@/shared/lib/time';
import { ChevronLeftIcon, ChevronRightIcon } from '@/shared/icons/animated';
import { AnimatedIconButton } from '@/shared/icons/AnimatedIconButton';

/* ══ A date + time range ════════════════════════════════════════════
   A month calendar where the first click picks the start day and the second
   the end (the days between shaded; a hover previews the range), then a start
   and an end time. Days and times are in the venue's timezone. The value is
   a pair of UTC instants; `to` is exclusive (an end time of 23:59 runs to the
   end of that day). */

export interface Span {
  fromUtc: number;
  toUtc: number;
}

export interface SpanDraft {
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endDate: string;
  endTime: string;
}

/** Longest span allowed, in days: past this a search would mean far too much data. */
export const MAX_SPAN_DAYS = 31;

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** The draft as UTC instants (null if incomplete). */
export function draftToSpan(d: SpanDraft, tz: string): Span | null {
  if (!d.startDate || !d.endDate || !d.startTime || !d.endTime) return null;
  const fromUtc = zonedMidnight(d.startDate, tz) + minutesOf(d.startTime) * 60_000;
  // "until 23:59" means the whole of that minute, i.e. to the end of the day
  const endMin = minutesOf(d.endTime);
  const toUtc = endMin >= 1439 ? zonedMidnight(addDays(d.endDate, 1), tz) : zonedMidnight(d.endDate, tz) + endMin * 60_000;
  return { fromUtc, toUtc };
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const monthOf = (date: string) => date.slice(0, 7);
function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}
const monthTitle = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fieldDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const longDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Day cells for a month, Monday first, padded with the neighbouring months' days. */
function monthGrid(month: string): { date: string; outside: boolean }[] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const start = addDays(first.toISOString().slice(0, 10), -lead);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const date = addDays(start, i);
    return { date, outside: monthOf(date) !== month };
  });
}

interface RangeCalendarProps {
  value: SpanDraft;
  onChange: (d: SpanDraft) => void;
  /** Latest day that can be picked (the venue's today). */
  max: string;
  tz: string;
  /** Place name for the timezone line, e.g. "Dubai". */
  place?: string;
}

export function RangeCalendar({ value, onChange, max, tz, place }: RangeCalendarProps) {
  const [view, setView] = useState(monthOf(value.endDate || max));
  // after a start is picked, the next click sets the end
  const [picking, setPicking] = useState<'start' | 'end'>('start');
  const [hover, setHover] = useState<string | null>(null);

  const lo = value.startDate;
  const hi = picking === 'end' && hover ? (hover >= lo ? hover : lo) : value.endDate;
  const inRange = (d: string) => lo && hi && d > lo && d < hi;

  const pick = (d: string) => {
    if (picking === 'start' || d < value.startDate) {
      onChange({ ...value, startDate: d, endDate: d });
      setPicking('end');
    } else {
      onChange({ ...value, endDate: d });
      setPicking('start');
      setHover(null);
    }
  };

  const span = draftToSpan(value, tz);
  const days = span ? (span.toUtc - span.fromUtc) / 86_400_000 : 0;
  const error = !span
    ? null
    : span.toUtc <= span.fromUtc
      ? 'The end must come after the start.'
      : days > MAX_SPAN_DAYS
        ? `Pick ${MAX_SPAN_DAYS} days or fewer.`
        : null;

  return (
    <div className="rcal">
      <header className="rcal__head">
        <strong aria-live="polite">{monthTitle(view)}</strong>
        <div className="rcal__nav">
          <AnimatedIconButton icon={ChevronLeftIcon} size={16} className="icon-btn icon-btn--sm icon-btn--ghost" aria-label="Previous month" onClick={() => setView(shiftMonth(view, -1))} />
          <AnimatedIconButton
            icon={ChevronRightIcon}
            size={16}
            className="icon-btn icon-btn--sm icon-btn--ghost"
            aria-label="Next month"
            onClick={() => setView(shiftMonth(view, 1))}
            disabled={view >= monthOf(max)}
          />
        </div>
      </header>

      <div className="rcal__grid" role="grid" aria-label={picking === 'end' ? 'Pick the end day' : 'Pick the start day'} onPointerLeave={() => setHover(null)}>
        {WEEKDAYS.map((d) => (
          <span key={d} className="rcal__weekday" role="columnheader">
            {d}
          </span>
        ))}
        {monthGrid(view).map(({ date, outside }) => {
          const isStart = date === lo;
          const isEnd = date === hi;
          return (
            <button
              key={date}
              type="button"
              role="gridcell"
              disabled={date > max}
              aria-selected={isStart || isEnd}
              aria-label={longDate(date)}
              className={[
                'rcal__day',
                outside && 'is-outside',
                isStart && 'is-start',
                isEnd && 'is-end',
                inRange(date) && 'is-between',
                lo && hi && lo !== hi && (isStart || isEnd) && 'is-edge',
                date === max && 'is-today',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => pick(date)}
              onPointerEnter={() => setHover(date)}
            >
              <span>{Number(date.slice(8))}</span>
            </button>
          );
        })}
      </div>

      <div className="rcal__fields">
        {(
          [
            ['Start', 'startDate', 'startTime'],
            ['End', 'endDate', 'endTime'],
          ] as const
        ).map(([label, dKey, tKey]) => (
          <div key={label} className="rcal__field">
            <span className="rcal__label">{label}</span>
            <div className="rcal__inputs">
              <button
                type="button"
                className={`rcal__date ${picking === (label === 'Start' ? 'start' : 'end') ? 'is-next' : ''}`}
                onClick={() => {
                  setPicking(label === 'Start' ? 'start' : 'end');
                  setView(monthOf(value[dKey]));
                }}
                aria-label={`${label} day: ${longDate(value[dKey])}. Pick on the calendar.`}
              >
                {fieldDate(value[dKey])}
              </button>
              <input
                type="time"
                className="rcal__time"
                aria-label={`${label} time`}
                value={value[tKey]}
                step={60}
                onChange={(e) => onChange({ ...value, [tKey]: e.target.value })}
              />
            </div>
          </div>
        ))}
      </div>

      {error ? <p className="field__error rcal__error">{error}</p> : null}
      <p className="rcal__tz">
        {place ? `${place} time` : 'Venue time'} ({gmtOffset(tz)})
      </p>
    </div>
  );
}
