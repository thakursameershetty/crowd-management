import { useEffect, useState } from 'react';

/**
 * Whether a sticky header is currently stuck under the top bar.
 *
 * Put the returned ref on a zero-height marker placed just above the sticky
 * element: once the marker scrolls up past the line the header sticks at, the
 * header below it is pinned. That line is the bottom of the top bar
 * (--topbar-h) plus, inside a card with a sticky head, the pinned part of it
 * (--card-pin-h, which changes as filters come and go, so it is read on every
 * check). Used to show a shadow only while it is floating over content.
 */
export function useStuck() {
  const [marker, setMarker] = useState<HTMLElement | null>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    if (!marker) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const css = getComputedStyle(marker);
      const line = (parseFloat(css.getPropertyValue('--topbar-h')) || 0) + (parseFloat(css.getPropertyValue('--card-pin-h')) || 0);
      setStuck(marker.getBoundingClientRect().top < line + 1);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [marker]);

  return [setMarker, stuck] as const;
}
