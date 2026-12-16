/**
 * Tab visibility, for keeping a live dashboard smooth.
 *
 * Background tabs pause requestAnimationFrame but not the live feed, so data
 * piles up while you are away. On return everything would otherwise animate
 * from minutes-old values at once and stutter. For RESUME_MS after the tab
 * becomes visible:
 *  - isResuming() is true: JS animations (rolling numbers, chart tweens) snap
 *    to their new values instead of animating;
 *  - <html data-resuming> is set: CSS transitions and entrance animations are
 *    switched off (see index.css).
 *
 * Imported first in main.tsx so this listener runs before any other
 * visibilitychange handler (they fire in registration order).
 */

const RESUME_MS = 900;
let resumingUntil = 0;
let clearTimer = 0;

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    resumingUntil = performance.now() + RESUME_MS;
    document.documentElement.setAttribute('data-resuming', '');
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => document.documentElement.removeAttribute('data-resuming'), RESUME_MS);
  });
}

/** True for a moment after the tab comes back into view. */
export const isResuming = () => performance.now() < resumingUntil;

/** True while the tab is in the background. */
export const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** Animate only when someone can see it and is not just returning to the tab. */
export const shouldAnimate = () => !isHidden() && !isResuming();
