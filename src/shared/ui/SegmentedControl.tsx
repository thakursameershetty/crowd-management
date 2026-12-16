import { useRef, type KeyboardEvent, type ReactNode } from 'react';

interface SegmentedControlProps<T extends string> {
  value: T;
  /** `icon` is shown instead of the label when `iconOnly` is set; the label stays as the accessible name and tooltip. */
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  size?: 'md' | 'sm';
  iconOnly?: boolean;
}

/** Pill-shaped radio group with a sliding thumb. Arrow keys move the selection. */
export function SegmentedControl<T extends string>({ value, options, onChange, label, size = 'md', iconOnly = false }: SegmentedControlProps<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (index + dir + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div className={`segmented segmented--${size} ${iconOnly ? 'segmented--icons' : ''}`} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      <span
        className="segmented__thumb"
        aria-hidden
        style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className={`segmented__option ${o.value === value ? 'is-selected' : ''}`}
          onClick={() => onChange(o.value)}
          aria-label={iconOnly ? o.label : undefined}
          title={iconOnly ? o.label : undefined}
        >
          {iconOnly && o.icon ? o.icon : o.label}
        </button>
      ))}
    </div>
  );
}
