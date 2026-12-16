import { formatNumber } from '@/shared/lib/format';
import { ChevronLeftIcon, ChevronRightIcon } from '@/shared/icons/animated';
import { AnimatedIconButton } from '@/shared/icons/AnimatedIconButton';
import { Select } from './Select';

/** Page sizes offered by the page-size selector. */
const PAGE_SIZES = [10, 25, 50] as const;

interface PaginationProps {
  page: number;
  totalPages: number;
  totalRecords: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  disabled?: boolean;
  /** What is counted, e.g. "people": "Showing 1–25 of 200 people". */
  unit?: string;
}

/** Compact page list: 1 … 4 5 [6] 7 8 … 20 */
function pageList(page: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: (number | '…')[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(total - 1, page + 1);
  if (start > 2) pages.push('…');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('…');
  pages.push(total);
  return pages;
}

export function Pagination({
  page,
  totalPages,
  totalRecords,
  pageSize,
  onPageChange,
  onPageSizeChange,
  disabled,
  unit,
}: PaginationProps) {
  const from = totalRecords ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, totalRecords);

  return (
    <nav className="pagination" aria-label="Pagination">
      <p className="pagination__summary">
        Showing <strong>{formatNumber(from)}–{formatNumber(to)}</strong> of{' '}
        <strong>{formatNumber(totalRecords)}</strong>
        {unit ? ` ${unit}` : ''}
      </p>

      <div className="pagination__pages">
        <AnimatedIconButton
          icon={ChevronLeftIcon}
          size={16}
          className="page-btn"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          aria-label="Previous page"
        />
        {pageList(page, totalPages).map((p, i) =>
          p === '…' ? (
            <span key={`gap-${i}`} className="page-gap">…</span>
          ) : (
            <button
              type="button"
              key={p}
              className={`page-btn ${p === page ? 'page-btn--active' : ''}`}
              onClick={() => onPageChange(p)}
              disabled={disabled}
              aria-current={p === page ? 'page' : undefined}
            >
              {p}
            </button>
          ),
        )}
        <AnimatedIconButton
          icon={ChevronRightIcon}
          size={16}
          className="page-btn"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
          aria-label="Next page"
        />
      </div>

      <div className="pagination__size">
        <span>Rows per page</span>
        <Select
          size="sm"
          label="Rows per page"
          placement="top"
          align="end"
          value={pageSize}
          onChange={onPageSizeChange}
          options={PAGE_SIZES.map((s) => ({ value: s, label: String(s) }))}
        />
      </div>
    </nav>
  );
}
