export interface ChartItem {
  key: string;
  label: string;
  count: number;
  percentage: number;
  color: string;
}

/** Fill colour per lead status, matching the status badges used everywhere else. */
export const STATUS_FILL: Record<string, string> = {
  new: 'var(--ink-2)',
  contacted: 'var(--violet)',
  interested: 'var(--lime)',
  not_interested: 'var(--red)',
  send_info: 'var(--amber)',
  meeting_booked: 'var(--cyan)',
  dead: 'var(--ink-3)',
};

/**
 * Cycle for lead sources, which are free text and cannot be keyed to a token.
 * Cyan is deliberately absent: it is reserved for the LinkedIn cohort, so a lead whose
 * source happens to be "linkedin" can never render the same colour as the cohort.
 */
export const SOURCE_FILL = [
  'var(--violet)',
  'var(--lime)',
  'var(--amber)',
  'var(--ink-2)',
  'var(--red)',
  'var(--ink-3)',
];

/**
 * Lead mix as a chart rather than a column of single hairlines.
 *
 * Two reads of the same data: a 100% share strip across the top, where each segment is
 * its true share of the whole, then one bar per category scaled against the largest
 * category so a small slice is still a visible bar instead of a sliver. The count and
 * the share are always printed beside the label, so bar length is a comparison aid and
 * never the measurement.
 */
export default function DistributionChart({
  title,
  items,
  total,
}: {
  title: string;
  items: ChartItem[];
  total: number;
}) {
  const max = Math.max(1, ...items.map((item) => item.count));
  const pctSum = items.reduce((sum, item) => sum + item.percentage, 0) || 1;

  return (
    <div className="panel">
      <div className="panel-head">
        <h2 className="text-[12px] font-bold text-foreground">{title}</h2>
        <p className="text-[10.5px] text-ink-2">
          {total} lead{total === 1 ? '' : 's'}
        </p>
      </div>

      <div className="px-4 py-4">
        {items.length === 0 ? (
          <p className="text-[11.5px] text-ink-2 py-8 text-center">
            nothing matches these filters
          </p>
        ) : (
          <>
            {/* whole-book share strip */}
            <div className="flex w-full h-3 rounded-[2px] overflow-hidden border border-border">
              {items.map((item) => (
                <div
                  key={item.key}
                  title={`${item.label}: ${item.count} (${item.percentage}%)`}
                  style={{
                    width: `${(item.percentage / pctSum) * 100}%`,
                    backgroundColor: item.color,
                  }}
                />
              ))}
            </div>
            <div className="flex items-center justify-between text-[10px] text-ink-2 mt-1.5 mb-4">
              <span>0%</span>
              <span>share of {total}</span>
              <span>100%</span>
            </div>

            {/* per-category bars, scaled against the largest */}
            <div className="space-y-3">
              {items.map((item) => (
                <div key={item.key}>
                  <div className="flex items-baseline justify-between gap-3 mb-1.5">
                    <span className="flex items-center gap-2 text-[11.5px] text-ink-2 truncate">
                      <span
                        className="w-2 h-2 rounded-[1px] shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.label}
                    </span>
                    <span className="text-[11px] text-ink-2 shrink-0">
                      <span className="text-foreground font-bold">{item.count}</span>
                      <span className="text-ink-3"> / {item.percentage}%</span>
                    </span>
                  </div>
                  <div className="w-full bg-card border border-border rounded-[2px] h-3">
                    <div
                      className="h-full rounded-[2px] transition-all"
                      style={{
                        width: `${Math.max(2, (item.count / max) * 100)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
