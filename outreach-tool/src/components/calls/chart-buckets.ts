/**
 * Bucketing for the talk-time and cost charts. Pure functions, no React, so the arithmetic
 * that decides what a bar means can be run and checked on its own.
 *
 * A point is a moment and a number: seconds of talk time, seconds Telnyx billed, or dollars
 * spent. The bucketing is identical for all three, so the same chart can show any of them.
 */

export interface MetricPoint {
  created_at: string;
  /** Seconds, or dollars when the metric is cost. */
  value: number;
}

export interface Bucket {
  /** Sort key: the start of the bucket, in milliseconds. */
  start: number;
  label: string;
  value: number;
  calls: number;
}

export type BucketUnit = 'hour' | 'day' | 'week';

/** 1h 07m, 8m, or 45s when it is under a minute. */
export const formatDuration = (seconds: number) => {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
};

/** $0.43, or $1.28 when the total has grown. Sub-cent amounts keep three decimals. */
export const formatCost = (dollars: number) => {
  if (dollars === 0) return '$0.00';
  if (dollars < 0.01) return `$${dollars.toFixed(3)}`;
  if (dollars < 1) return `$${dollars.toFixed(2)}`;
  return `$${dollars.toFixed(2)}`;
};

const dayKey = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Monday of the week a date falls in, so weekly bars line up with a working week. */
const weekStartDate = (d: Date) => {
  const copy = new Date(d);
  const day = (copy.getDay() + 6) % 7; // 0 = Monday
  copy.setDate(copy.getDate() - day);
  copy.setHours(0, 0, 0, 0);
  return copy;
};

/**
 * Every period the unit divides the range into, in order.
 *
 * An hour reading covers the whole calendar day it belongs to, midnight to 11pm, so a day
 * with one late call still shows where in the day it happened rather than one bar filling
 * the chart. Days and weeks run from the first period to the last.
 */
const periods = (unit: BucketUnit, earliest: Date, latest: Date): Date[] => {
  const starts: Date[] = [];

  if (unit === 'hour') {
    const dayStart = new Date(earliest);
    dayStart.setHours(0, 0, 0, 0);
    for (let hour = 0; hour < 24; hour += 1) {
      starts.push(new Date(dayStart.getTime() + hour * 60 * 60 * 1000));
    }
    return starts;
  }

  if (unit === 'day') {
    const cursor = new Date(earliest);
    cursor.setHours(0, 0, 0, 0);
    const end = new Date(latest);
    end.setHours(0, 0, 0, 0);
    while (cursor.getTime() <= end.getTime()) {
      starts.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return starts;
  }

  const cursor = weekStartDate(earliest);
  const end = weekStartDate(latest);
  while (cursor.getTime() <= end.getTime()) {
    starts.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 7);
  }
  return starts;
};

/** Which period a moment belongs to, using the same local-day rule as the call log. */
const keyOf = (unit: BucketUnit, d: Date) =>
  unit === 'hour'
    ? `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}`
    : unit === 'day'
      ? dayKey(d)
      : dayKey(weekStartDate(d));

const labelOf = (unit: BucketUnit, start: Date) =>
  unit === 'hour'
    ? start.toLocaleTimeString(undefined, { hour: 'numeric' })
    : unit === 'day'
      ? start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
      : `w/c ${start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;

/** Buckets for one unit, plus how many points it could not place. */
const assemble = (points: MetricPoint[], unit: BucketUnit, earliest: Date, latest: Date) => {
  const starts = periods(unit, earliest, latest);
  const buckets: Bucket[] = starts.map((start) => ({
    start: start.getTime(),
    label: labelOf(unit, start),
    value: 0,
    calls: 0,
  }));

  const indexByKey = new Map<string, number>();
  starts.forEach((start, i) => indexByKey.set(keyOf(unit, start), i));

  let dropped = 0;
  points.forEach((point) => {
    const d = new Date(point.created_at);
    const index = indexByKey.get(keyOf(unit, d));
    if (index === undefined) {
      dropped += 1;
      return;
    }
    buckets[index].value += point.value;
    buckets[index].calls += 1;
  });

  return { buckets, dropped };
};

/**
 * Group points per hour, day or week, depending on how wide the date filter is.
 *
 * The unit follows the window rather than the data: a single day is read by the hour,
 * anything up to about two months by the day, and a longer span by the week. Empty periods
 * are kept, so a quiet day reads as a gap instead of closing up and making a busy week look
 * even.
 */
export const buildBuckets = (
  points: MetricPoint[],
  singleDay: boolean,
): { buckets: Bucket[]; unit: BucketUnit } => {
  const valid = points.filter((point) => !Number.isNaN(new Date(point.created_at).getTime()));
  if (valid.length === 0) return { buckets: [], unit: 'day' };

  const times = valid.map((point) => new Date(point.created_at).getTime());
  const earliest = new Date(Math.min(...times));
  const latest = new Date(Math.max(...times));
  const spanDays = (Math.max(...times) - Math.min(...times)) / (24 * 60 * 60 * 1000);

  const preferred: BucketUnit = singleDay ? 'hour' : spanDays <= 62 ? 'day' : 'week';
  const attempt = assemble(valid, preferred, earliest, latest);

  /*
   * An hourly axis is one calendar day, so a point from any other day has nowhere to go.
   * Falling back to days keeps the bars summing to the same total as the calls counted,
   * rather than quietly leaving minutes out of the chart.
   */
  if (attempt.dropped > 0 && preferred !== 'day') {
    return { buckets: assemble(valid, 'day', earliest, latest).buckets, unit: 'day' };
  }

  return { buckets: attempt.buckets, unit: preferred };
};
