import { useCallback, useState } from 'react';
import { flushSync } from 'react-dom';

/* The card grows into its expanded view, and shrinks back into its place on
   close, with the browser's View Transitions: it snapshots the card, renders
   the dialog, and animates one box between the two while the old content
   fades out and the new fades in (see "Morph" in index.css). Browsers without
   the API, and reduced-motion users, simply open and close. */

/** The view-transition name the card and its dialog share (one card opens at a time). */
export const MORPH_NAME = 'focus-card';

export const canMorph = () =>
  typeof document !== 'undefined' &&
  'startViewTransition' in document &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useFocusMorph<T>() {
  const [open, setOpen] = useState<T | null>(null);
  // on close, the card coming back carries the name so the dialog can shrink into it
  const [cardNamed, setCardNamed] = useState(false);

  /** Opens with `value`, morphing out of `card`. */
  const expand = useCallback((value: T, card: HTMLElement | null) => {
    if (!canMorph()) return setOpen(value);
    // the outgoing card is the morph's start; the dialog (named in FocusDialog) its end.
    // Once the "before" snapshot is taken, take the name off again: React reuses this
    // element for the card's placeholder, and two elements may not share a name.
    if (card) card.style.viewTransitionName = MORPH_NAME;
    document.startViewTransition(() => {
      if (card) card.style.viewTransitionName = '';
      flushSync(() => setOpen(value));
    });
  }, []);

  /** Closes, morphing back into the card. */
  const collapse = useCallback(() => {
    if (!canMorph()) return setOpen(null);
    const t = document.startViewTransition(() =>
      flushSync(() => {
        setCardNamed(true);
        setOpen(null);
      }),
    );
    void t.finished.finally(() => setCardNamed(false));
  }, []);

  return {
    open,
    expand,
    collapse,
    /** Style for the card element while it is the target of a closing morph. */
    cardStyle: cardNamed ? { viewTransitionName: MORPH_NAME } : undefined,
    morphs: canMorph(),
  };
}
