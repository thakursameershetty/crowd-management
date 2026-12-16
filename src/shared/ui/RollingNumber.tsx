import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { springOf, stillness } from './RollingCounter';
import { shouldAnimate } from '@/shared/lib/visibility';

/* ══ Rolling number ═══════════════════════════════════════
   The display-only sibling of RollingCounter: no buttons and no
   drag, just a number that rolls like an odometer whenever the
   `value` prop changes (live occupancy ticking, a refresh landing).

   Everything that makes the counter read well is kept as-is:
   - each column COUNTS (ones = value, tens = value/10 …), so
     9 → 10 rolls forward and a carry ripples up the number;
   - one spring per column (the same springOf), ones first and each
     column to the left `stagger` ms later;
   - a spinning digit smears with blur in proportion to its speed;
   - the loop parks itself the moment every column has settled.

   What changes is sizing. The counter is a fixed 46px slab; these
   sit inside headings of any size, so the window is in em. Each column
   is as wide as the digit it rests on, measured in the number's own
   font, so "1,073" sets like ordinary text instead of every digit
   sitting in a "0"-wide slot. The width eases with the roll.

   On first paint it rolls up from zero, so a card that has just
   loaded counts in rather than popping in. Reduced motion skips all
   of it and simply shows the number. */

/* enough for 9,999,999 — the largest daily footfall in sight */
const PLACES = 7;
const MAX = 10 ** PLACES - 1;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/* Each digit's advance width in em, per font (family + weight + style), measured
   once from real text so it matches the rendering exactly. */
const widthCache = new Map<string, number[]>();
function digitWidths(el: HTMLElement): number[] | null {
  const cs = getComputedStyle(el);
  const key = `${cs.fontFamily}|${cs.fontWeight}|${cs.fontStyle}|${cs.fontStretch}`;
  const hit = widthCache.get(key);
  if (hit) return hit;
  const probe = document.createElement('span');
  probe.style.cssText =
    'position:absolute;visibility:hidden;white-space:pre;font-size:100px;letter-spacing:0;font-variant-numeric:proportional-nums;';
  probe.style.fontFamily = cs.fontFamily;
  probe.style.fontWeight = cs.fontWeight;
  probe.style.fontStyle = cs.fontStyle;
  el.appendChild(probe);
  const out: number[] = [];
  for (let d = 0; d < 10; d++) {
    probe.textContent = String(d);
    out.push(probe.getBoundingClientRect().width / 100);
  }
  probe.remove();
  if (!out.every((w) => w > 0)) return null;
  // only cache once the web font is in, so a fallback-font measurement is not kept
  if (document.fonts?.status === 'loaded') widthCache.set(key, out);
  return out;
}

type Col = { pos: number; vel: number; target: number; due: number[]; next: number[] };

interface RollingNumberProps {
  value: number;
  /** Pad with leading zeros, e.g. 2 for the minutes in "1h 05m". */
  minDigits?: number;
  /** Thousands separators. */
  separators?: boolean;
  /** how lively a digit lands, 0..100 */
  bounce?: number;
  /** ms between one column moving and the next */
  stagger?: number;
  /** how much a spinning digit smears, 0..100 */
  blur?: number;
  className?: string;
}

export function RollingNumber({
  value,
  minDigits = 1,
  separators = true,
  bounce = 45,
  stagger = 45,
  blur = 50,
  className = '',
}: RollingNumberProps) {
  const target = clamp(Math.round(Number.isFinite(value) ? value : 0), 0, MAX);
  const strips = useRef<(HTMLSpanElement | null)[]>([]);
  // Start every column at 0 so the first paint counts up to the value.
  const cols = useRef<Col[]>(Array.from({ length: PLACES }, () => ({ pos: 0, vel: 0, target: 0, due: [], next: [] })));
  const raf = useRef(0);
  const knobs = useRef({ bounce, stagger, blur });
  const rootRef = useRef<HTMLSpanElement>(null);
  const [widths, setWidths] = useState<number[] | null>(null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    setWidths(digitWidths(el));
    // measure again once web fonts finish loading
    let live = true;
    document.fonts?.ready.then(() => live && rootRef.current && setWidths(digitWidths(rootRef.current)));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    knobs.current = { bounce, stagger, blur };
  }, [bounce, stagger, blur]);

  useEffect(() => {
    /* ── paint ── */
    const paint = () => {
      cols.current.forEach((c, p) => {
        const el = strips.current[p];
        if (!el) return;
        const m = ((c.pos % 10) + 10) % 10;
        const smear = Math.min(3, Math.abs(c.vel) * 2.4) * (knobs.current.blur / 50);
        el.style.transform = `translateY(calc(${(-m).toFixed(4)} * var(--rn-cell)))`;
        el.style.filter = smear > 0.15 ? `blur(${smear.toFixed(2)}px)` : '';
      });
    };

    const run = () => {
      if (raf.current) return;
      let prev = 0;
      const tick = (t: number) => {
        const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
        prev = t;
        const { k, d } = springOf(knobs.current.bounce);
        const now = performance.now();
        let busy = false;
        for (const c of cols.current) {
          // targets that have waited their turn
          while (c.due.length && c.due[0] <= now) {
            c.due.shift();
            c.target = c.next.shift()!;
          }
          if (c.due.length) busy = true;
          // far from home: jump most of the way in whole turns first (looks identical)
          const gap = c.target - c.pos;
          if (Math.abs(gap) > 24) c.pos += Math.round((gap - Math.sign(gap) * 24) / 10) * 10;
          c.vel += (c.target - c.pos) * k * dt;
          c.vel *= Math.pow(d, dt);
          c.pos += c.vel * dt;
          if (Math.abs(c.target - c.pos) < 0.004 && Math.abs(c.vel) < 0.004) {
            c.pos = c.target;
            c.vel = 0;
          } else busy = true;
        }
        paint();
        raf.current = busy ? requestAnimationFrame(tick) : 0;
      };
      raf.current = requestAnimationFrame(tick);
    };

    /* ── the value changed: schedule each column, ones first ── */
    const now = performance.now();
    // Snap instead of rolling when nobody would see it (background tab) or the
    // tab has just come back — rolling every number from minutes-old values
    // at once is what made returning to the tab stutter.
    const still = stillness() || !shouldAnimate();
    cols.current.forEach((c, p) => {
      const to = Math.floor(target / 10 ** p);
      if (still) {
        c.pos = c.target = to;
        c.vel = 0;
        c.due = [];
        c.next = [];
        return;
      }
      c.due.push(now + p * knobs.current.stagger);
      c.next.push(to);
    });
    if (still) paint();
    else run();
  }, [target]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );

  const shown = Math.max(minDigits, String(target).length);
  const text = separators ? target.toLocaleString('en-US') : String(target).padStart(minDigits, '0');

  return (
    <span ref={rootRef} className={`rn ${className}`}>
      {/* The real number as ordinary inline text: what screen readers read and
          what a copy picks up. Zero-sized, so it takes no room; the rolling
          strips beside it are aria-hidden and unselectable. */}
      <span className="rn__text">{text}</span>
      <span className="rn__digits" aria-hidden>
        {Array.from({ length: PLACES }, (_, i) => {
          const p = PLACES - 1 - i;
          return (
            <span key={p} className="rn__pair">
              <span
                className="rn__col"
                data-on={p < shown || undefined}
                style={widths ? { ['--rn-w' as string]: `${widths[Math.floor(target / 10 ** p) % 10].toFixed(4)}em` } : undefined}
              >
                <span
                  className="rn__strip"
                  ref={(el) => {
                    strips.current[p] = el;
                  }}
                />
              </span>
              {separators && (p === 3 || p === 6) && (
                <span className="rn__sep" data-on={shown > p || undefined} />
              )}
            </span>
          );
        })}
      </span>
    </span>
  );
}
