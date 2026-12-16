import { useEffect, useState } from 'react';

/**
 * True once the element has been on screen (30% visible) — for "grow in the
 * first time it is seen" animations.
 *
 * Returns a callback ref, so it also works for elements that only mount after
 * their data has loaded (a mount-time ref would miss them and never fire).
 */
export function useSeen<T extends Element>(threshold = 0.3) {
  const [el, setEl] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen, threshold]);

  return [setEl, seen] as const;
}
