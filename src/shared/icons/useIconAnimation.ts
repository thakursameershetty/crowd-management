import { type PointerEvent, useCallback, useEffect, useMemo, useRef } from 'react';
import type { AnimatedIconHandle } from './animated';
import { mouseOnly } from '@/shared/lib/pointer';

/**
 * Plays an animated icon when its *container* is hovered or focused — a whole
 * card, nav link or button — rather than only the glyph itself.
 *
 * - Spread `icon` on the icon: it passes the ref and the `aicon` class (which
 *   centres the svg in its box — see `.aicon` in index.css).
 * - Spread `trigger` on the container.
 *
 * Passing the ref puts the icon in "controlled" mode (lucide-animated's own
 * convention): it stops animating on its own hover and waits to be told.
 *
 * Commands run on the next animation frame, latest one wins — and never
 * before the component has finished mounting. A command can arrive earlier
 * than that: an auto-focused field fires its focus event during the very
 * first commit. In development, React's StrictMode then unmounts and remounts
 * everything once, and the unmount stops a running animation where it stands
 * — which froze the login page's "@" half-drawn. So early commands are
 * queued and played one frame after the (last) mount; if a start and a stop
 * land in the same frame, only the last one plays.
 */
export function useIconAnimation() {
  const ref = useRef<AnimatedIconHandle>(null);
  const pending = useRef(0);
  const mounted = useRef(false);
  const queued = useRef<'start' | 'stop' | null>(null);

  const exec = (command: 'start' | 'stop') => {
    const icon = ref.current;
    if (!icon) return;
    if (command === 'start') icon.startAnimation();
    else icon.stopAnimation();
  };

  const run = useCallback((command: 'start' | 'stop') => {
    cancelAnimationFrame(pending.current);
    if (!mounted.current) {
      queued.current = command; // played once mounting has settled (below)
      return;
    }
    pending.current = requestAnimationFrame(() => {
      pending.current = 0;
      exec(command);
    });
  }, []);

  // Mounted: play anything that arrived too early. Under StrictMode this runs,
  // is cleaned up, and runs again — the cleanup cancels the first frame, so
  // the command plays only after the final mount.
  useEffect(() => {
    mounted.current = true;
    if (queued.current) {
      const command = queued.current;
      pending.current = requestAnimationFrame(() => {
        pending.current = 0;
        queued.current = null;
        exec(command);
      });
    }
    return () => {
      mounted.current = false;
      cancelAnimationFrame(pending.current);
    };
  }, []);

  const start = useCallback(() => run('start'), [run]);
  const stop = useCallback(() => run('stop'), [run]);
  // touch: a tap plays the animation through (a finger "leaves" as it lifts)
  const leave = useCallback((e: PointerEvent) => {
    if (e.pointerType === 'mouse') run('stop');
  }, [run]);
  return useMemo(
    () => ({
      ref,
      start,
      stop,
      icon: { ref, className: 'aicon' },
      trigger: { onPointerEnter: start, onPointerLeave: leave, onFocus: start, onBlur: stop },
    }),
    [start, stop, leave],
  );
}

type Anim = ReturnType<typeof useIconAnimation>;

/** One container driving several icons (e.g. a select's leading icon and its chevron). */
export function triggerAll(...anims: Anim[]) {
  return {
    onPointerEnter: () => anims.forEach((a) => a.start()),
    onPointerLeave: mouseOnly(() => anims.forEach((a) => a.stop())),
    onFocus: () => anims.forEach((a) => a.start()),
    onBlur: () => anims.forEach((a) => a.stop()),
  };
}
