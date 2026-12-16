/** Joins class names, skipping falsy values (the shadcn `cn` helper, minus tailwind-merge). */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
