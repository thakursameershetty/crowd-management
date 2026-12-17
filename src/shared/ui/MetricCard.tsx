import type { ReactNode } from 'react';
import { Card } from './Card';
import type { AnimatedIcon } from '@/shared/icons/animated';
import { ErrorState, Skeleton } from './StateViews';
import { DeltaBadge } from './DeltaBadge';
import { RollingNumber } from './RollingNumber';

interface MetricCardProps {
  title: string;
  subtitle: string;
  icon: AnimatedIcon;
  value: ReactNode;
  change?: number | null;
  /** What the card shows, behind a "?" beside the title. */
  info?: { label: string; content: ReactNode };
  /** Can open on its own, large and live (see Card). */
  expandable?: boolean;
  /** The change is neither good nor bad (e.g. visit length): a grey pill. */
  neutral?: boolean;
  /** One line under the figure saying what the change is against, e.g. "vs 9,628 at this time yesterday". */
  compare?: ReactNode;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** A small visual that fills the rest of the card (trend, distribution…). */
  children?: ReactNode;
}

/** Big number + change pill + what it is compared with, then a visual that explains it. */
export function MetricCard({ title, subtitle, icon, info, value, change, neutral, compare, loading, error, onRetry, expandable, children }: MetricCardProps) {
  return (
    <Card title={title} subtitle={subtitle} icon={icon} info={info} onRefresh={onRetry} refreshing={loading} className="metric" expandable={expandable}>
      {error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : (
        <>
          <div className="metric__main">
            {loading ? <Skeleton height={44} width="60%" /> : <p className="metric__value">{value}</p>}
          </div>
          {/* the change sits with what it is measured against: [↑ 7.5%] vs 1,480 yesterday */}
          <div className="metric__compare">
            {loading ? (
              <Skeleton height={12} width="70%" />
            ) : (
              <>
                <DeltaBadge change={change} neutral={neutral} />
                {compare && <span className="metric__compare-text">{compare}</span>}
              </>
            )}
          </div>
          {children && <div className="metric__viz">{children}</div>}
        </>
      )}
    </Card>
  );
}

/** "1h 05m" with smaller unit text, like "4h 23min" in health widgets. */
export function DurationValue({ parts }: { parts: { value: string; unit: string }[] }) {
  if (!parts.length) return <>—</>;
  return (
    <>
      {parts.map((p) => (
        <span key={p.unit} className="duration">
          <RollingNumber value={Number(p.value)} minDigits={p.value.length} separators={false} />
          <span className="duration__unit">{p.unit}</span>
        </span>
      ))}
    </>
  );
}
