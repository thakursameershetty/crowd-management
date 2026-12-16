import { useId } from 'react';

/* ══ The Crowd Management mark ══════════════════════════════════════
   Three people together: one in front, two behind (softer), the front one
   cut out of the others by a see-through gap, so it reads on any background.
   Drawn in currentColor, sized by its container (the .brand__mark tile).
   public/favicon.svg is the same drawing on the blue tile. */
export function BrandMark({ className = '' }: { className?: string }) {
  const gap = `bm-gap-${useId().replace(/:/g, '')}`;
  return (
    <svg className={`brand-glyph ${className}`} viewBox="0 0 32 32" fill="currentColor" aria-hidden focusable="false">
      <defs>
        <mask id={gap}>
          <rect width="32" height="32" fill="#fff" />
          <g fill="#000" stroke="#000" strokeWidth="3.2">
            <circle cx="16" cy="12.6" r="3.6" />
            <path d="M8.6 26.4v-2.6a7.4 7.4 0 0 1 14.8 0v2.6z" />
          </g>
        </mask>
      </defs>
      <g opacity="0.6" mask={`url(#${gap})`}>
        <circle cx="9" cy="11.4" r="2.7" />
        <path d="M3.8 24.6v-2.3a5.2 5.2 0 0 1 10.4 0v2.3a1.2 1.2 0 0 1-1.2 1.2H5a1.2 1.2 0 0 1-1.2-1.2z" />
        <circle cx="23" cy="11.4" r="2.7" />
        <path d="M17.8 24.6v-2.3a5.2 5.2 0 0 1 10.4 0v2.3a1.2 1.2 0 0 1-1.2 1.2H19a1.2 1.2 0 0 1-1.2-1.2z" />
      </g>
      <circle cx="16" cy="12.6" r="3.6" />
      <path d="M8.6 25.2v-1.4a7.4 7.4 0 0 1 14.8 0v1.4a1.4 1.4 0 0 1-1.4 1.4H10a1.4 1.4 0 0 1-1.4-1.4z" />
    </svg>
  );
}
