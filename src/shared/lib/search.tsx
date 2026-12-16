import type { ReactNode } from 'react';

/* ══ Name search ════════════════════════════════════════════════════
   Case- and accent-insensitive ("jose" finds "José"), every word must match
   somewhere ("ada ru" finds "Ada Runolfsdottir"), and matches are marked in
   the original text, accents and all. */

/** One character, folded: lower case, accents dropped. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The words of a query, folded; empty when there is nothing to search for. */
export function searchTerms(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean);
}

/** The folded text plus, for each folded position, the original index it came from. */
function folded(text: string) {
  let out = '';
  const map: number[] = [];
  [...text].forEach((ch, i) => {
    const f = fold(ch);
    for (let k = 0; k < f.length; k++) map.push(i);
    out += f;
  });
  return { out, map, chars: [...text] };
}

export function matchesAll(text: string, terms: string[]): boolean {
  if (!terms.length) return true;
  const { out } = folded(text);
  return terms.every((t) => out.includes(t));
}

/** `text` with every occurrence of every term wrapped in <mark className="hl">. */
export function highlight(text: string, terms: string[]): ReactNode {
  if (!terms.length) return text;
  const { out, map, chars } = folded(text);
  const on = new Array<boolean>(chars.length).fill(false);
  for (const t of terms) {
    let from = 0;
    for (let at = out.indexOf(t, from); at !== -1; at = out.indexOf(t, from)) {
      for (let k = at; k < at + t.length; k++) on[map[k]] = true;
      from = at + t.length;
    }
  }
  if (!on.some(Boolean)) return text;
  const parts: ReactNode[] = [];
  let i = 0;
  while (i < chars.length) {
    let j = i;
    while (j < chars.length && on[j] === on[i]) j++;
    const piece = chars.slice(i, j).join('');
    parts.push(on[i] ? <mark key={i} className="hl">{piece}</mark> : piece);
    i = j;
  }
  return parts;
}
