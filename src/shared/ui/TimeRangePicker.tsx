import { useEffect, useRef, useState } from 'react';
import { formatClock } from '@/shared/lib/format';
import { ChevronDownIcon, ClockIcon } from '@/shared/icons/animated';
import { triggerAll, useIconAnimation } from '@/shared/icons/useIconAnimation';
import { usePopover } from './usePopover';

/** Minutes since local midnight; `to` is exclusive (1440 = end of day). */
export interface TimeRange {
  from: number;
  to: number;
}

export const FULL_DAY: TimeRange = { from: 0, to: 1440 };

export const PRESETS: { label: string; range: TimeRange }[] = [
  { label: 'All day', range: FULL_DAY },
  { label: 'Morning', range: { from: 6 * 60, to: 12 * 60 } },
  { label: 'Afternoon', range: { from: 12 * 60, to: 18 * 60 } },
  { label: 'Evening', range: { from: 18 * 60, to: 24 * 60 } },
];

const MINUTES = [0, 15, 30, 45];

export const isFullDay = (r: TimeRange) => r.from === 0 && r.to === 1440;
export const formatRange = (r: TimeRange) => (isFullDay(r) ? 'All day' : `${formatClock(r.from)} – ${formatClock(r.to)}`);

interface TimeColumnProps {
  title: string;
  value: number;
  onChange: (minutes: number) => void;
  /** Allow 24:00 (for the end of the range). */
  allowEndOfDay?: boolean;
}

/** Hour + minute scroll columns for one end of the range. */
export function TimeColumn({ title, value, onChange, allowEndOfDay }: TimeColumnProps) {
  const hour = Math.floor(value / 60);
  const minute = value % 60;
  const hours = Array.from({ length: allowEndOfDay ? 25 : 24 }, (_, h) => h);
  const hourList = useRef<HTMLDivElement>(null);

  // Keep the selected hour centred in its list (also after picking a preset).
  // Scrolls only the list itself, never the page.
  useEffect(() => {
    const list = hourList.current;
    const el = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (list && el) list.scrollTo({ top: el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2, behavior: 'smooth' });
  }, [hour]);

  return (
    <fieldset className="timecol">
      <legend>{title}</legend>
      <div className="timecol__lists">
        <div className="timecol__list" role="listbox" aria-label={`${title} hour`} ref={hourList}>
          {hours.map((h) => (
            <button
              key={h}
              type="button"
              role="option"
              aria-selected={h === hour}
              className={h === hour ? 'is-selected' : ''}
              onClick={() => onChange(h === 24 ? 1440 : h * 60 + minute)}
            >
              {String(h).padStart(2, '0')}
            </button>
          ))}
        </div>
        <div className="timecol__list" role="listbox" aria-label={`${title} minute`}>
          {MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              role="option"
              aria-selected={m === minute}
              className={m === minute ? 'is-selected' : ''}
              disabled={hour === 24 && m !== 0}
              onClick={() => onChange(hour * 60 + m)}
            >
              {String(m).padStart(2, '0')}
            </button>
          ))}
        </div>
      </div>
      <output className="timecol__value">{formatClock(value)}</output>
    </fieldset>
  );
}

interface TimeRangePickerProps {
  value: TimeRange;
  onChange: (range: TimeRange) => void;
  align?: 'start' | 'end';
}

/** Picks a time window within the selected day (drafted, then applied). */
export function TimeRangePicker({ value, onChange, align = 'end' }: TimeRangePickerProps) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover<HTMLButtonElement>();
  const [draft, setDraft] = useState(value);
  const valid = draft.from < draft.to;
  const clockIcon = useIconAnimation();
  const chevronIcon = useIconAnimation();

  const openPicker = () => {
    setDraft(value);
    setOpen(true);
  };
  const apply = (range = draft) => {
    onChange(range);
    close();
  };

  return (
    <div className="timepicker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`select__trigger ${!isFullDay(value) ? 'is-filtered' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Time window: ${formatRange(value)}`}
        onClick={() => (open ? close(false) : openPicker())}
        {...triggerAll(clockIcon, chevronIcon)}
      >
        <span className="select__icon">
          <ClockIcon {...clockIcon.icon} size={16} />
        </span>
        <span className="select__value">{formatRange(value)}</span>
        <ChevronDownIcon ref={chevronIcon.ref} size={16} className={`aicon select__chevron ${open ? 'is-open' : ''}`} />
      </button>

      {open && (
        <div className={`popover popover--${align} timepicker__panel`} role="dialog" aria-label="Choose a time window">
          <div className="timepicker__presets">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`chip ${p.range.from === draft.from && p.range.to === draft.to ? 'is-active' : ''}`}
                onClick={() => setDraft(p.range)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="timepicker__cols">
            <TimeColumn title="From" value={draft.from} onChange={(from) => setDraft((d) => ({ ...d, from }))} />
            <span className="timepicker__dash" aria-hidden>→</span>
            <TimeColumn title="To" value={draft.to} allowEndOfDay onChange={(to) => setDraft((d) => ({ ...d, to }))} />
          </div>
          {!valid && <p className="field__error">“From” must be earlier than “To”.</p>}
          <footer className="timepicker__foot">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => apply(FULL_DAY)}>
              Reset
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => apply()} disabled={!valid}>
              Apply
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
