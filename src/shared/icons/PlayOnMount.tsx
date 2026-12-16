import { useEffect } from 'react';
import type { AnimatedIcon } from './animated';
import { useIconAnimation } from './useIconAnimation';
import { shouldAnimate } from '@/shared/lib/visibility';

/**
 * Plays an animated icon once as it appears — an entry arrow on a new feed
 * row, the ✓ next to the selected option. Give it a `key` that changes to
 * replay it (e.g. a change badge's value).
 */
export function PlayOnMount({ icon: Icon, size = 16, className = '' }: { icon: AnimatedIcon; size?: number; className?: string }) {
  const anim = useIconAnimation();
  useEffect(() => {
    if (!shouldAnimate()) return; // background tab or just returned: show it still
    // next frame, so the icon has painted in its resting state first
    const id = requestAnimationFrame(() => anim.start());
    return () => cancelAnimationFrame(id);
  }, [anim]);
  return <Icon ref={anim.ref} size={size} className={`aicon ${className}`} />;
}
