'use client';

import { useMemo, useState } from 'react';
import { Clock, DollarSign } from 'lucide-react';
import type { CallLog } from '@/components/calls/calls-types';
import { buildBuckets, formatCost, formatDuration, type MetricPoint } from '@/components/calls/chart-buckets';

/** What the chart is measuring. */
export type ChartMetric = 'talk' | 'billed' | 'cost';

const METRICS: { key: ChartMetric; label: string; hint: string }[] = [
  { key: 'talk', label: 'Talk time', hint: 'Time actually spent talking, as our own call log measured it.' },
  { key: 'billed', label: 'Billed time', hint: "The carrier leg as Telnyx billed it: every call rounds up to the next full minute." },
  { key: 'cost', label: 'Cost', hint: 'What Telnyx charged, every line of the call added up.' },
];

interface CallMetricsChartProps {
  /** The calls the page is currently showing, already filtered. */
  logs: CallLog[];
  /** The date window in words, so the chart can say what it covers. */
  rangePhrase: string;
  /**
   * True when the filter is a single day. The chart is told this rather than working it out
   * from its own label: an earlier version sniffed the wording and, because the page passes
   * the phrase without the "Calls" prefix, never matched it, so the hourly axis was dead.
   */
  singleDay: boolean;
}

const valueOf = (log: CallLog, metric: ChartMetric) => {
  if (metric === 'talk') return log.duration_seconds || 0;
  if (metric === 'billed') return log.billed_seconds || 0;
  return Number(log.cost_usd || 0);
};

const formatValue = (value: number, metric: ChartMetric) =>
  metric === 'cost' ? formatCost(value) : formatDuration(value);

/**
 * Talk time, billed time or cost for whatever the page is filtered to.
 *
 * It is built from the same rows the log below renders, so the chart and the table can
 * never disagree about the same filter. Billed time and cost come from the Telnyx sync;
 * until a sync has run they read zero and the chart says so rather than pretending.
 */
export default function CallMetricsChart({ logs, rangePhrase, singleDay }: CallMetricsChartProps) {
  const [metric, setMetric] = useState<ChartMetric>('talk');

  const activeMetric = METRICS.find((m) => m.key === metric) || METRICS[0];

  const points: MetricPoint[] = useMemo(
    () => logs.map((log) => ({ created_at: log.created_at, value: valueOf(log, metric) })),
    [logs, metric],
  );

  const { buckets, unit } = useMemo(() => buildBuckets(points, singleDay), [points, singleDay]);

  const total = points.reduce((sum, point) => sum + point.value, 0);
  const callsWithValue = points.filter((point) => point.value > 0).length;
  const answeredCount = logs.filter((log) => log.status === 'answered' || log.status === 'completed').length;

  const peak = buckets.reduce((max, bucket) => Math.max(max, bucket.value), 0);
  const average = callsWithValue > 0 ? total / callsWithValue : 0;
  // Bars carry their own value when there is room for it; a dense chart would be noise.
  const showValues = buckets.length <= 16;
  const labelEvery = buckets.length > 24 ? 6 : buckets.length > 16 ? 3 : buckets.length > 14 ? 2 : 1;
  const needsSync = metric !== 'talk' && total === 0 && logs.length > 0;

  return (
    <div className="bg-secondary border border-border rounded-xl p-5 mb-4">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            {metric === 'cost' ? <DollarSign className="w-4 h-4 text-muted" /> : <Clock className="w-4 h-4 text-muted" />}
            {activeMetric.label}
          </h2>
          <p className="text-xs text-muted mt-0.5">
            {activeMetric.hint} {rangePhrase ? `Shown ${rangePhrase}, by ${unit}.` : `Shown for all calls, by ${unit}.`}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <div className="flex items-center gap-1">
            {METRICS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setMetric(option.key)}
                className={`text-xs px-2.5 py-1 rounded-lg border transition ${
                  metric === option.key
                    ? 'bg-primary/20 text-accent border-primary/40'
                    : 'text-muted border-border hover:text-foreground hover:bg-card'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="flex items-end gap-5 text-right">
            <div>
              <p className="text-xl font-bold text-foreground">{formatValue(total, metric)}</p>
              <p className="text-[11px] text-muted uppercase tracking-wide">Total</p>
            </div>
            <div>
              <p className="text-xl font-bold text-foreground">{logs.length}</p>
              <p className="text-[11px] text-muted uppercase tracking-wide">Calls</p>
            </div>
            <div>
              <p className="text-xl font-bold text-foreground">{answeredCount}</p>
              <p className="text-[11px] text-muted uppercase tracking-wide">Answered</p>
            </div>
            <div>
              <p className="text-xl font-bold text-foreground">{formatValue(average, metric)}</p>
              <p className="text-[11px] text-muted uppercase tracking-wide">
                {metric === 'cost' ? 'Per billed call' : 'Per call'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {needsSync ? (
        <p className="text-xs text-muted py-10 text-center">
          Nothing synced from Telnyx for this filter yet. Open Call Recordings and run a sync.
        </p>
      ) : buckets.length === 0 || total === 0 ? (
        <p className="text-xs text-muted py-10 text-center">
          No {metric === 'cost' ? 'cost' : 'talk time'} recorded{rangePhrase ? ` ${rangePhrase}` : ''}.
        </p>
      ) : (
        <>
          <div
            className="h-40 flex items-end gap-1"
            role="img"
            aria-label={`${activeMetric.label} ${rangePhrase || 'for all calls'}: ${formatValue(total, metric)} across ${logs.length} calls, busiest ${unit} ${formatValue(peak, metric)}.`}
          >
            {buckets.map((bucket) => {
              const pct = peak > 0 ? (bucket.value / peak) * 100 : 0;
              return (
                <div
                  key={bucket.start}
                  className="flex-1 h-full flex flex-col justify-end items-center group"
                  title={`${bucket.label}: ${formatValue(bucket.value, metric)} across ${bucket.calls} call${bucket.calls === 1 ? '' : 's'}`}
                >
                  {showValues && bucket.value > 0 && (
                    <span className="text-[10px] text-muted mb-1">{formatValue(bucket.value, metric)}</span>
                  )}
                  <div
                    className="w-full rounded-t bg-primary/60 group-hover:bg-primary transition-colors"
                    // A bucket with a sliver still gets a visible bar, so a quiet hour does
                    // not look like no calls at all.
                    style={{ height: bucket.value > 0 ? `${Math.max(pct, 2)}%` : '0%' }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1 mt-1.5">
            {buckets.map((bucket, i) => (
              <span key={bucket.start} className="flex-1 text-center text-[10px] text-muted truncate">
                {i % labelEvery === 0 ? bucket.label : ''}
              </span>
            ))}
          </div>

          <p className="text-[11px] text-muted mt-3">
            Busiest {unit}: {formatValue(peak, metric)}. Hover a bar for its calls.
          </p>
        </>
      )}
    </div>
  );
}
