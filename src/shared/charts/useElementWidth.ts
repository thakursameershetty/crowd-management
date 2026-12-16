import { useEffect, useState } from 'react';

/**
 * Tracks an element's size with ResizeObserver so charts stay responsive.
 *
 * Returns a *callback* ref, so it works for elements that mount later (e.g. a
 * chart that only renders once its data has loaded) — a plain ref read in a
 * mount-only effect would miss those and leave the size at 0.
 */
export function useElementSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.floor(width), height: Math.floor(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);

  return [setEl, size] as const;
}

/** Width only — for charts with a fixed height. */
export function useElementWidth<T extends HTMLElement>() {
  const [ref, { width }] = useElementSize<T>();
  return [ref, width] as const;
}
