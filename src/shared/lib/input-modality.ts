/* Focus rings are for keyboard users. Browsers also draw them after a tap or
   click when the app moves focus itself (opening a sheet, a list, a dialog),
   which looks like a stray blue box. Track how the user is interacting and
   expose it as <html data-input="keyboard | pointer">; the CSS shows rings
   only in keyboard mode. Imported once from main.tsx. */

const root = document.documentElement;
const set = (mode: 'keyboard' | 'pointer') => {
  if (root.dataset.input !== mode) root.dataset.input = mode;
};

set('pointer');
// navigation keys mean keyboard use; typing in a field doesn't need rings elsewhere
const NAV_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Enter', ' ', 'Escape']);
document.addEventListener('keydown', (e) => {
  if (!e.metaKey && !e.ctrlKey && !e.altKey && NAV_KEYS.has(e.key)) set('keyboard');
}, true);
document.addEventListener('pointerdown', () => set('pointer'), true);

export {};
