/* ══ CSV export ═════════════════════════════════════════════════════
   RFC 4180 quoting, a UTF-8 byte-order mark so Excel reads accented names
   correctly, and cells that a spreadsheet would run as a formula (starting
   with = + - @ or a tab/CR) defused with a leading apostrophe. */

const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: string | number | null | undefined): string {
  if (value == null) return '';
  let s = String(value);
  // numbers are data, not formulas: only text gets the guard
  if (typeof value === 'string' && FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Saves a file without leaving the page. */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // let the download start before the URL is released
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves CSV text as a file (with a byte-order mark, so Excel reads it as UTF-8). */
export function downloadCsv(filename: string, text: string) {
  downloadBlob(filename, new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }));
}

/** "Dubai Mall" -> "dubai-mall": safe in a filename on every OS. */
export const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);

/** "2026-12-15 14:19:11" in `tz`: sortable, and spreadsheets read it as a date-time. */
const stampFormats = new Map<string, Intl.DateTimeFormat>();
export function localStamp(t: number | null, tz: string): string {
  if (t == null) return '';
  let f = stampFormats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    stampFormats.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
