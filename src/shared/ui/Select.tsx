import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { AnimatedIcon } from '@/shared/icons/animated';
import { CheckIcon, ChevronDownIcon } from '@/shared/icons/animated';
import { PlayOnMount } from '@/shared/icons/PlayOnMount';
import { triggerAll, useIconAnimation } from '@/shared/icons/useIconAnimation';
import { usePopover } from './usePopover';

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
  description?: string;
  leading?: ReactNode;
  /** Shorter text for the closed trigger (e.g. "Wed" for "Wednesday"). */
  short?: string;
  /** A small tag at the row's right end, e.g. "Today". */
  tag?: { text: string; tone?: 'accent' | 'muted' };
}

interface SelectProps<T extends string | number> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name, e.g. "Site". */
  label: string;
  /** Animated leading icon; plays while the trigger is hovered or focused. */
  icon?: AnimatedIcon;
  size?: 'md' | 'sm';
  align?: 'start' | 'end';
  placement?: 'bottom' | 'top';
  className?: string;
  disabled?: boolean;
}

/** Custom listbox dropdown (WAI-ARIA select-only combobox pattern). */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  label,
  icon: Icon,
  size = 'md',
  align = 'start',
  placement = 'bottom',
  className = '',
  disabled,
}: SelectProps<T>) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover<HTMLButtonElement>();
  const listRef = useRef<HTMLUListElement>(null);
  const id = useId();
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(selectedIndex);
  const selected = options[selectedIndex];
  const iconAnim = useIconAnimation();
  const chevronAnim = useIconAnimation();

  useEffect(() => {
    if (!open) return;
    listRef.current?.focus();
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
  };

  const choose = (i: number) => {
    onChange(options[i].value);
    close();
  };

  const onTriggerKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openList();
    }
  };

  const onListKey = (e: KeyboardEvent) => {
    const last = options.length - 1;
    const moves: Record<string, () => void> = {
      ArrowDown: () => setActive((a) => Math.min(last, a + 1)),
      ArrowUp: () => setActive((a) => Math.max(0, a - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => choose(active),
      ' ': () => choose(active),
      Tab: () => close(false),
    };
    if (moves[e.key]) {
      if (e.key !== 'Tab') e.preventDefault();
      moves[e.key]();
      return;
    }
    // Type-ahead: jump to the next option starting with the typed letter.
    if (e.key.length === 1) {
      const ch = e.key.toLowerCase();
      const next = options.findIndex((o, i) => i > active && o.label.toLowerCase().startsWith(ch));
      const wrap = options.findIndex((o) => o.label.toLowerCase().startsWith(ch));
      if (next >= 0 || wrap >= 0) setActive(next >= 0 ? next : wrap);
    }
  };

  return (
    <div className={`select select--${size} ${className}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="select__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label ?? ''}${selected?.tag ? ` (${selected.tag.text})` : ''}`}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onTriggerKey}
        disabled={disabled}
        {...triggerAll(iconAnim, chevronAnim)}
      >
        {Icon && (
          <span className="select__icon">
            <Icon {...iconAnim.icon} size={18} />
          </span>
        )}
        {selected?.leading}
        <span className="select__value" title={selected?.label}>{selected?.short ?? selected?.label}</span>
        <ChevronDownIcon ref={chevronAnim.ref} size={16} className={`aicon select__chevron ${open ? 'is-open' : ''}`} />
      </button>

      {open && (
        <ul
          ref={listRef}
          className={`popover popover--${align} popover--${placement} select__list`}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={onListKey}
        >
          {options.map((o, i) => (
            <li
              key={String(o.value)}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              className={`select__option ${i === active ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(i)}
            >
              {o.leading}
              <span className="select__option-text" title={o.description ? `${o.label}\n${o.description}` : o.label}>
                <span className="select__option-label">{o.label}</span>
                {o.description && <small>{o.description}</small>}
              </span>
              {o.tag && <span className={`select__tag select__tag--${o.tag.tone ?? 'muted'}`}>{o.tag.text}</span>}
              {/* the check keeps its slot on every row, so tags line up */}
              <span className="select__check-slot" aria-hidden>
                {o.value === value && <PlayOnMount icon={CheckIcon} size={16} className="select__check" />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
