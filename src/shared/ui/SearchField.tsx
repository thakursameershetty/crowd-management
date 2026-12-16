import { forwardRef } from 'react';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name, e.g. "Search visitors by name". */
  label: string;
  placeholder?: string;
  /** A key hint shown at the right while the field is empty, e.g. "/". */
  shortcut?: string;
  className?: string;
}

/** Search input with a leading icon, a clear button, and Escape to clear. */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  { value, onChange, label, placeholder, shortcut, className = '' },
  inputRef,
) {
  return (
    <label className={`search-field ${className}`}>
      <span className="sr-only">{label}</span>
      <svg className="search-field__icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        className="search-field__input"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault();
            e.stopPropagation();
            onChange('');
          }
        }}
        autoComplete="off"
        spellCheck={false}
      />
      {value ? (
        <button type="button" className="search-field__clear" aria-label="Clear search" onClick={() => onChange('')}>
          ×
        </button>
      ) : (
        shortcut && (
          <kbd className="search-field__kbd" aria-hidden>
            {shortcut}
          </kbd>
        )
      )}
    </label>
  );
});
