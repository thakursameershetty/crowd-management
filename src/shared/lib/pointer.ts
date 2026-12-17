import type { PointerEvent } from 'react';

/**
 * Runs a "pointer left" handler for a mouse only. A finger "leaves" the moment
 * it lifts, so on touch a chart readout or a tooltip opened by a tap would
 * vanish at once; with this, a tap selects and the selection stays until the
 * next tap.
 */
export const mouseOnly =
  <E extends Element>(fn: (e: PointerEvent<E>) => void) =>
  (e: PointerEvent<E>) => {
    if (e.pointerType === 'mouse') fn(e);
  };
