'use client';

import { useMemo } from 'react';
import { Clock } from 'lucide-react';
import type { CallLog } from '@/components/calls/calls-types';
import { buildBuckets, formatDuration } from '@/components/calls/chart-buckets';

interface CallMinutesChartProps {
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

/**
 * Talk time for whatever the page is filtered to.
 *
 * It is built from the same rows the log below renders, so the chart and the table can
 * never disagree about how much was called.
 */
export default function CallMinutesChart({ logs, rangePhrase, singleDay }: CallMinutesChartProps) {
  const totalSeconds = logs.reduce((sum, log) => sum + (log.duration_seconds || 0), 0);
  const callsWithDuration = logs.filter((log) => (log.duration_seconds || 0) > 0).length;
  const answeredCount = logs.filter((log) => log.status === 'answered' || log.status === 'completed').length;

  const { buckets, unit } = useMemo(() => buildBuckets(logs, singleDay), [logs, singleDay]);

  const peakSeconds = buckets.reduce((max, b) => Math.max(max, b.seconds), 0);
  const averageSeconds = callsWithDuration > 0 ? Math.round(totalSeconds / callsWithDuration) : 0;
  // Bars carry their own value when there is room for it; a dense chart would be noise.
  const showValues = buckets.length <= 16;
  const labelEvery = buckets.length > 24 ? 6 : buckets.length > 16 ? 3 : buckets.length > 14 ? 2 : 1;

  return (
    <div className="bg-secondary border border-border rounded-xl p-5 mb-4">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Clock className="w-4 h-4 text-muted" />
            Minutes called
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Talk time {rangePhrase || 'on all calls'}, by {unit}.
          </p>
        </div>
        <div className="flex items-end gap-5 text-right">
          <div>
            <p className="text-xl font-bold text-foreground">{formatDuration(totalSeconds)}</p>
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
            <p className="text-xl font-bold text-foreground">{formatDuration(averageSeconds)}</p>
            <p className="text-[11px] text-muted uppercase tracking-wide">Avg per call</p>
          </div>
        </div>
      </div>

      {buckets.length === 0 || totalSeconds === 0 ? (
        <p className="text-xs text-muted py-10 text-center">
          No talk time recorded{rangePhrase ? ` ${rangePhrase}` : ''}.
        </p>
      ) : (
        <>
          <div
            className="h-40 flex items-end gap-1"
            role="img"
            aria-label={`Talk time ${rangePhrase || 'on all calls'}, ${formatDuration(totalSeconds)} across ${logs.length} calls, longest ${unit} ${formatDuration(peakSeconds)}.`}
          >
            {buckets.map((bucket) => {
              const pct = peakSeconds > 0 ? (bucket.seconds / peakSeconds) * 100 : 0;
              return (
                <div
                  key={bucket.start}
                  className="flex-1 h-full flex flex-col justify-end items-center group"
                  title={`${bucket.label}: ${formatDuration(bucket.seconds)} across ${bucket.calls} call${bucket.calls === 1 ? '' : 's'}`}
                >
                  {showValues && bucket.seconds > 0 && (
                    <span className="text-[10px] text-muted mb-1">{formatDuration(bucket.seconds)}</span>
                  )}
                  <div
                    className="w-full rounded-t bg-primary/60 group-hover:bg-primary transition-colors"
                    // A bucket with a few seconds still gets a visible sliver, so a quiet
                    // hour does not look like no calls at all.
                    style={{ height: bucket.seconds > 0 ? `${Math.max(pct, 2)}%` : '0%' }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-1 mt-1.5">
            {buckets.map((bucket, i) => (
              <span
                key={bucket.start}
                className="flex-1 text-center text-[10px] text-muted truncate"
              >
                {i % labelEvery === 0 ? bucket.label : ''}
              </span>
            ))}
          </div>

          <p className="text-[11px] text-muted mt-3">
            Busiest {unit}: {formatDuration(peakSeconds)}. Hover a bar for its calls.
          </p>
        </>
      )}
    </div>
  );
}
