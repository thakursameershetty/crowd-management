import { useCallback, useState } from 'react';

/**
 * Content that can move between places on the page without being rebuilt.
 * Render it once with createPortal(content, host), and give each place it can
 * live (the card, the expanded dialog) `ref={place}`: the host element moves
 * to whichever place is on the page. React sees one unchanged tree, so the
 * content keeps its state and data (nothing refetches or reloads) and only
 * its size changes.
 */
export function useMovableContent() {
  const [host] = useState(() => {
    const el = document.createElement('div');
    el.className = 'movable';
    return el;
  });
  const place = useCallback(
    (slot: HTMLElement | null) => {
      if (slot && host.parentNode !== slot) slot.appendChild(host);
    },
    [host],
  );
  return { host, place };
}
