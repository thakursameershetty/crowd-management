import { formatNumber } from '@/shared/lib/format';
import { useRealtime } from '../context/SocketContext';

/**
 * While "This site only" is on, alerts at other sites are hidden and don't count
 * on the bell. Say so when some are unread, with a way to show them.
 */
export function ElsewhereHint({ siteOnly, onShow }: { siteOnly: boolean; onShow: () => void }) {
  const { unreadElsewhere } = useRealtime();
  if (!siteOnly || !unreadElsewhere) return null;
  return (
    <button type="button" className="alerts__elsewhere" onClick={onShow}>
      <span className="alerts__elsewhere-dot" aria-hidden />
      {formatNumber(unreadElsewhere)} new at other sites
      <span className="alerts__elsewhere-cta">Show</span>
    </button>
  );
}
