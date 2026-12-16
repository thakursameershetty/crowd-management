import { ArrowDownIcon, ArrowUpIcon } from '@/shared/icons/animated';
import { PlayOnMount } from '@/shared/icons/PlayOnMount';

interface DeltaBadgeProps {
  /** Percent change; null renders nothing. */
  change: number | null | undefined;
  /** Render on a dark/coloured background. */
  inverse?: boolean;
  /** Grey whichever way it moved: for figures where up isn't better or worse. */
  neutral?: boolean;
}

/** "12.5%" under 100, "2,341%" from 100 up: a decimal on a huge change is noise. */
const pct = (v: number) => (v >= 100 ? `${Math.round(v).toLocaleString('en-US')}%` : `${v.toFixed(1)}%`);

/** Small "↑ 12.5%" pill: green when up, red when down, grey when flat (or `neutral`). */
export function DeltaBadge({ change, inverse, neutral }: DeltaBadgeProps) {
  if (change == null || !Number.isFinite(change)) return null;
  const dir = change > 0.05 ? 'up' : change < -0.05 ? 'down' : 'flat';
  return (
    <span className={`delta delta--${neutral ? 'flat' : dir} ${inverse ? 'delta--inverse' : ''}`} title="Change vs comparison period">
      {dir === 'up' && <PlayOnMount key={change.toFixed(1)} icon={ArrowUpIcon} size={13} />}
      {dir === 'down' && <PlayOnMount key={change.toFixed(1)} icon={ArrowDownIcon} size={13} />}
      {dir === 'flat' ? '0%' : pct(Math.abs(change))}
    </span>
  );
}
