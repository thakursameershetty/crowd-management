/* Smooth caret input — adapted from Skiper UI's "skiper106" (skiper-ui.com,
   by gxuri) via its shadcn registry: @skiper-ui/skiper106.

   Changes for this project:
   - no `dialkit`: that is a live tuning panel for their demo page, not
     something to ship. Its tuned values are fixed below (spring 500/30/0.5),
     and `type` / `placeholder` come from props;
   - Tailwind classes replaced with this project's CSS (.scaret in index.css),
     so the field keeps the app's own .input styling;
   - the caret's x now includes the input's left border width — the original
     sits in a borderless wrapper, ours is a bordered field;
   - forwards a ref and focus handlers, so it drops in for a plain <input>;
   - type="email" renders as a text input with inputMode="email": email
     inputs do not expose the cursor position (selectionStart is always null
     by spec), so the caret could not follow it. Phones still get the email
     keyboard; validation is the form's job. */

import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentPropsWithoutRef,
} from 'react';

/** The caret's glide: quick, a touch of give, never a visible wobble. */
const SPRING = { stiffness: 500, damping: 30, mass: 0.5 };

// Browsers draw masked password characters differently; measure with the right one.
const PASSWORD_CHAR = typeof navigator !== 'undefined' && /firefox|fxios/i.test(navigator.userAgent) ? '●' : '•';

type SmoothCaretInputProps = Omit<ComponentPropsWithoutRef<'input'>, 'type'> & {
  type?: 'text' | 'email' | 'password';
};

/**
 * A text input whose caret glides to the cursor position on a spring instead
 * of jumping. The native caret is hidden (caret-color: transparent) and a
 * drawn one follows the text measured up to the cursor.
 */
export const SmoothCaretInput = forwardRef<HTMLInputElement, SmoothCaretInputProps>(function SmoothCaretInput(
  { className = '', value, defaultValue, onChange, onBlur, type = 'text', style, ...props },
  ref,
) {
  const [internalValue, setInternalValue] = useState(defaultValue ?? '');
  const caretX = useMotionValue(0);
  const caretOpacity = useMotionValue(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const prefersReducedMotion = useReducedMotion();
  useImperativeHandle(ref, () => inputRef.current!, []);

  const isControlled = value !== undefined;
  const springCaretX = useSpring(caretX, prefersReducedMotion ? { stiffness: 10000, damping: 100, mass: 0.1 } : SPRING);
  const inputValue = isControlled ? String(value) : String(internalValue);

  /* ── measuring the text before the caret ── */
  const syncMeasureSpan = () => {
    const input = inputRef.current;
    const span = measureRef.current;
    if (!input || !span) return;
    const styles = window.getComputedStyle(input);
    let fontSize = styles.fontSize;
    // Safari draws • password dots larger than the font says
    if (PASSWORD_CHAR === '•' && input.type === 'password' && !/chrome|chromium|crios/i.test(navigator.userAgent)) {
      fontSize = `${parseFloat(fontSize) + 6.25}px`;
    }
    span.style.font = `${styles.fontStyle} ${styles.fontWeight} ${fontSize} ${styles.fontFamily}`;
    span.style.letterSpacing = styles.letterSpacing;
    span.style.fontFeatureSettings = styles.fontFeatureSettings;
    span.style.fontVariationSettings = styles.fontVariationSettings;
  };

  /** x of the caret from the input's outer left edge (border + padding + text). */
  const measurePrefixWidth = (text: string) => {
    const input = inputRef.current;
    const span = measureRef.current;
    if (!input || !span) return null;
    syncMeasureSpan();
    span.textContent = text;
    const styles = window.getComputedStyle(input);
    const lead = (parseFloat(styles.borderLeftWidth) || 0) + (parseFloat(styles.paddingLeft) || 0);
    return text.length > 0 ? span.offsetWidth + lead : lead - 1;
  };

  const scrollCaretIntoView = (target: HTMLInputElement, absoluteWidth: number) => {
    const styles = window.getComputedStyle(target);
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const maxScroll = Math.max(0, target.scrollWidth - target.clientWidth);
    const visibleRight = target.scrollLeft + target.clientWidth - paddingRight;
    const visibleLeft = target.scrollLeft + paddingLeft;
    if (absoluteWidth > visibleRight) {
      target.scrollLeft = Math.min(absoluteWidth - target.clientWidth + paddingRight, maxScroll);
    } else if (absoluteWidth < visibleLeft) {
      target.scrollLeft = Math.max(0, absoluteWidth - paddingLeft);
    }
  };

  const getCaretIndex = (target: HTMLInputElement) => {
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    if (start === end) return start;
    return target.selectionDirection === 'backward' ? start : end;
  };

  const updateCaretFromInput = (target: HTMLInputElement) => {
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    const hasSelection = start !== end;
    const caretIndex = getCaretIndex(target);
    const textBeforeCaret = target.type === 'password' ? PASSWORD_CHAR.repeat(caretIndex) : target.value.slice(0, caretIndex);

    const absoluteWidth = measurePrefixWidth(textBeforeCaret);
    if (absoluteWidth === null) return;
    scrollCaretIntoView(target, absoluteWidth);

    const styles = window.getComputedStyle(target);
    const border = parseFloat(styles.borderLeftWidth) || 0;
    const paddingLeft = parseFloat(styles.paddingLeft) || 0;
    const paddingRight = parseFloat(styles.paddingRight) || 0;
    const caretPosition = absoluteWidth - target.scrollLeft;
    const minX = border + paddingLeft - 1;
    const maxX = border + target.clientWidth - paddingRight;
    const visible = caretPosition >= minX && caretPosition <= maxX + 1;

    caretX.set(Math.min(caretPosition, maxX));
    // hide the drawn caret while text is selected (the selection shows instead)
    caretOpacity.set(!visible || hasSelection ? 0 : 1);
  };

  // latest closure for listeners registered once
  const updateCaretRef = useRef(updateCaretFromInput);
  useEffect(() => {
    updateCaretRef.current = updateCaretFromInput;
  });

  useEffect(() => {
    const input = inputRef.current;
    if (input && document.activeElement === input) updateCaretRef.current(input);
  }, [inputValue, type]);

  useEffect(() => {
    const input = inputRef.current;
    const container = containerRef.current;
    if (!input || !container) return;

    const updateIfFocused = () => {
      if (document.activeElement === input) updateCaretRef.current(input);
    };
    const onSelectionChange = () => {
      if (document.activeElement !== input) return;
      requestAnimationFrame(updateIfFocused);
    };

    document.addEventListener('selectionchange', onSelectionChange);
    document.fonts.addEventListener('loadingdone', updateIfFocused);
    void document.fonts.ready.then(updateIfFocused);
    input.addEventListener('scroll', updateIfFocused);
    input.addEventListener('focus', updateIfFocused);
    const ro = new ResizeObserver(updateIfFocused);
    ro.observe(container);
    updateIfFocused();

    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      document.fonts.removeEventListener('loadingdone', updateIfFocused);
      input.removeEventListener('scroll', updateIfFocused);
      input.removeEventListener('focus', updateIfFocused);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className="scaret">
      <input
        {...(type === 'email' ? { inputMode: 'email' as const, autoCapitalize: 'off', spellCheck: false } : null)}
        {...props}
        ref={inputRef}
        type={type === 'email' ? 'text' : type}
        className={`scaret__input ${className}`}
        style={style}
        value={inputValue}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          if (!isControlled) setInternalValue(e.target.value);
          onChange?.(e);
          const target = e.target;
          requestAnimationFrame(() => updateCaretRef.current(target));
        }}
        onBlur={(e) => {
          caretOpacity.set(0);
          onBlur?.(e);
        }}
      />
      <span ref={measureRef} aria-hidden className="scaret__measure" />
      <motion.span aria-hidden className="scaret__caret" style={{ x: springCaretX, opacity: caretOpacity }} />
    </div>
  );
});
