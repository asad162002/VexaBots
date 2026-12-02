'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  /** 1-based page number. */
  page: number;
  /** Rows per page, used to work out the range on screen and the page count. */
  pageSize: number;
  /** Rows matching the current filters, not only the rows on this page. */
  total: number;
  onPageChange: (page: number) => void;
  /** What is being counted, e.g. "leads". */
  itemLabel?: string;
  /** True while a page is being fetched, so the controls cannot be double fired. */
  disabled?: boolean;
}

/**
 * Page control for a list read a page at a time.
 *
 * The row count comes from the query's exact count, so the range on the left describes
 * the whole result set rather than the rows that happen to be loaded. The window of page
 * numbers is capped, so a table with thousands of rows does not render thousands of
 * buttons, and the first and last page stay one click away.
 */
export default function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  itemLabel = 'items',
  disabled = false,
}: PaginationProps) {
  if (total === 0) return null;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page, 1), pageCount);
  const first = (current - 1) * pageSize + 1;
  const last = Math.min(current * pageSize, total);

  const buttonBase =
    'min-w-8 h-8 px-2 rounded-[3px] text-[11.5px] flex items-center justify-center transition disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-secondary border border-border rounded-[3px] px-4 py-3 mt-4">
      <p className="text-[11px] text-ink-3">
        showing <span className="text-foreground">{first}-{last}</span> of{' '}
        <span className="text-foreground">{total}</span> {itemLabel}
      </p>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(current - 1)}
          disabled={disabled || current <= 1}
          aria-label="Previous page"
          className={`${buttonBase} text-ink-2 hover:text-foreground hover:bg-card`}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {pageWindow(current, pageCount).map((entry, index) =>
          entry === null ? (
            <span key={`gap-${index}`} className="px-1 text-[11px] text-ink-3">
              ...
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              disabled={disabled}
              aria-current={entry === current ? 'page' : undefined}
              className={`${buttonBase} ${
                entry === current
                  ? 'bg-primary text-primary-foreground font-bold'
                  : 'text-ink-2 hover:text-foreground hover:bg-card'
              }`}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(current + 1)}
          disabled={disabled || current >= pageCount}
          aria-label="Next page"
          className={`${buttonBase} text-ink-2 hover:text-foreground hover:bg-card`}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Page numbers to render: a window around the current page with the two ends pinned, so
 * the control keeps the same width however many pages there are. A null is an ellipsis.
 */
function pageWindow(page: number, pageCount: number, span = 1): (number | null)[] {
  if (pageCount <= 7) {
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  }

  const start = Math.max(2, page - span);
  const end = Math.min(pageCount - 1, page + span);
  const pages: (number | null)[] = [1];

  if (start > 2) pages.push(null);
  for (let p = start; p <= end; p += 1) pages.push(p);
  if (end < pageCount - 1) pages.push(null);
  pages.push(pageCount);

  return pages;
}
