import { useEffect, useState } from 'react';

/**
 * Whether a sticky header is currently stuck under the top bar.
 *
 * Put the returned ref on a zero-height marker placed just above the sticky
 * element: once the marker scrolls up past the bottom of the top bar
 * (--topbar-h), the header below it is pinned. Used to show a shadow only
 * while it is actually floating over content.
 */
export function useStuck() {
  const [marker, setMarker] = useState<HTMLElement | null>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    if (!marker) return;
    const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 0;
    const io = new IntersectionObserver(
      ([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < offset + 1),
      { rootMargin: `-${Math.round(offset) + 1}px 0px 0px 0px`, threshold: 0 },
    );
    io.observe(marker);
    return () => io.disconnect();
  }, [marker]);

  return [setMarker, stuck] as const;
}
