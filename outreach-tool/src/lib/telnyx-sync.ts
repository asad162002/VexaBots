import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CHARGE_TYPES,
  digitsOnly,
  listCharges,
  listRecordings,
  type TelnyxCharge,
  type TelnyxRecording,
} from './telnyx-api';

/** A call_logs row as the matcher needs to see it. */
export interface CallRow {
  id: string;
  direction: string | null;
  from_number: string | null;
  to_number: string | null;
  created_at: string;
  telnyx_call_control_id: string | null;
  telnyx_call_session_id: string | null;
}

/** The Telnyx side of a match, however it arrived. */
export interface MatchableRecord {
  telnyx_call_control_id?: string | null;
  telnyx_session_id?: string | null;
  direction?: string | null;
  from?: string | null;
  to?: string | null;
  started_at?: string | null;
}

export interface LineTotals {
  charges: number;
  billedSeconds: number;
  costUsd: number;
}

export interface SyncSummary {
  windowDays: number;
  charges: number;
  chargesStored: number;
  recordings: number;
  recordingsAttached: number;
  matchedCalls: number;
  unmatchedRecords: number;
  totalBilledSeconds: number;
  totalCostUsd: number;
  currency: string;
  byLine: Record<string, LineTotals>;
  errors: string[];
  syncedAt: string;
}

/** A record is only matched to a call placed within this long of it. */
export const MATCH_WINDOW_MS = 5 * 60 * 1000;

/**
 * Which call a Telnyx record belongs to.
 *
 * The ids come first: a record that carries the call's control id or session id is matched
 * outright. Failing that, the dialled number and the time it started are used, which is the
 * only join available for calls our own logging never linked to Telnyx.
 *
 * `claimed` holds the rows already taken, so two different call legs can never be attached
 * to one call.
 */
export const matchCall = (
  record: MatchableRecord,
  rows: CallRow[],
  claimed: Set<string> = new Set(),
): CallRow | null => {
  const controlId = record.telnyx_call_control_id?.trim() || null;
  const sessionId = record.telnyx_session_id?.trim() || null;

  if (controlId) {
    const byControl = rows.find((row) => row.telnyx_call_control_id === controlId);
    if (byControl) return byControl;
  }
  if (sessionId) {
    const bySession = rows.find((row) => row.telnyx_call_session_id === sessionId);
    if (bySession) return bySession;
  }

  const to = digitsOnly(record.to);
  if (!to || !record.started_at) return null;
  const startedAt = new Date(record.started_at).getTime();
  if (Number.isNaN(startedAt)) return null;

  let best: CallRow | null = null;
  let bestDelta = Number.POSITIVE_INFINITY;

  for (const row of rows) {
    if (claimed.has(row.id)) continue;
    // A row that already names a different Telnyx call is not this one.
    if (row.telnyx_call_control_id || row.telnyx_call_session_id) continue;
    if (digitsOnly(row.to_number) !== to) continue;
    if (record.direction && row.direction && record.direction !== row.direction) continue;

    const delta = Math.abs(new Date(row.created_at).getTime() - startedAt);
    if (delta > MATCH_WINDOW_MS) continue;
    if (delta < bestDelta) {
      best = row;
      bestDelta = delta;
    }
  }

  return best;
};

const asRecord = (charge: TelnyxCharge): MatchableRecord => ({
  telnyx_call_control_id: charge.telnyx_call_control_id,
  telnyx_session_id: charge.telnyx_session_id,
  direction: charge.direction,
  from: charge.cli,
  to: charge.dest_number || charge.cld,
  started_at: charge.started_at,
});

const asRecordingRecord = (recording: TelnyxRecording): MatchableRecord => ({
  telnyx_call_control_id: recording.call_control_id,
  telnyx_session_id: recording.call_session_id,
  from: recording.from,
  to: recording.to,
  started_at: recording.created_at,
});

const num = (value: string | number | null | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * One sync at a time.
 *
 * The page refreshes stale figures on load and also has a button, and a second tab can ask
 * at the same moment. Two runs would fetch the same windows twice, race on the same rows,
 * and take twice as long: a second caller waits for the run already going instead.
 */
let inFlight: Promise<SyncSummary> | null = null;

export async function syncTelnyxCalls(db: SupabaseClient, days: number): Promise<SyncSummary> {
  if (inFlight) return inFlight;

  inFlight = runSync(db, days);
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}

/**
 * Pull what Telnyx charged and what it recorded, attach both to our calls, and store the
 * result.
 *
 * Idempotent: charges are keyed by leg plus product line, so re-running a window updates
 * rather than duplicates. Every failure is collected and reported rather than thrown, so a
 * Telnyx hiccup leaves the page working off what was already stored.
 */
async function runSync(db: SupabaseClient, days: number): Promise<SyncSummary> {
  const windowDays = Math.min(Math.max(Math.round(days) || 30, 1), 90);
  const syncedAt = new Date().toISOString();

  const summary: SyncSummary = {
    windowDays,
    charges: 0,
    chargesStored: 0,
    recordings: 0,
    recordingsAttached: 0,
    matchedCalls: 0,
    unmatchedRecords: 0,
    totalBilledSeconds: 0,
    totalCostUsd: 0,
    currency: 'USD',
    byLine: {},
    errors: [],
    syncedAt,
  };

  const sinceIso = new Date(Date.now() - (windowDays + 1) * 24 * 60 * 60 * 1000).toISOString();
  const untilIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  // Every call we might be able to attach a charge to.
  const { data: rowData, error: rowError } = await db
    .from('call_logs')
    .select('id, direction, from_number, to_number, created_at, telnyx_call_control_id, telnyx_call_session_id')
    .gte('created_at', sinceIso);

  if (rowError) summary.errors.push(`Reading call_logs: ${rowError.message}`);
  const rows = (rowData ?? []) as CallRow[];

  // Charges, one product line at a time.
  const charges: TelnyxCharge[] = [];
  for (const type of CHARGE_TYPES) {
    const { charges: fetched, error } = await listCharges(type, windowDays);
    if (error) summary.errors.push(`${type}: ${error}`);
    charges.push(...fetched);
  }
  summary.charges = charges.length;

  // Totals per line, over everything Telnyx returned, matched or not: this is the bill.
  for (const charge of charges) {
    const line = (summary.byLine[charge.record_type] ||= { charges: 0, billedSeconds: 0, costUsd: 0 });
    line.charges += 1;
    line.billedSeconds += num(charge.billed_sec);
    line.costUsd += num(charge.cost);
    summary.totalBilledSeconds += num(charge.billed_sec);
    summary.totalCostUsd += num(charge.cost);
    if (charge.currency) summary.currency = charge.currency;
  }

  /*
   * The three lines of one call share a leg id, so the leg is matched once and all of its
   * lines point at the same call.
   */
  const claimed = new Set<string>();
  const callIdByLeg = new Map<string, string | null>();

  for (const charge of charges) {
    if (callIdByLeg.has(charge.id)) continue;
    const match = matchCall(asRecord(charge), rows, claimed);
    callIdByLeg.set(charge.id, match?.id ?? null);
    if (match) {
      claimed.add(match.id);
      summary.matchedCalls = claimed.size;
    }
  }

  summary.unmatchedRecords = charges.filter((c) => !callIdByLeg.get(c.id)).length;

  // Store every charge, matched or not: an unmatched line is still money spent.
  const chargeRows = charges.map((charge) => ({
    telnyx_record_id: charge.id,
    record_type: charge.record_type,
    call_log_id: callIdByLeg.get(charge.id) ?? null,
    direction: charge.direction ?? null,
    from_number: charge.cli ?? null,
    to_number: charge.dest_number ?? charge.cld ?? null,
    started_at: charge.started_at ?? null,
    finished_at: charge.finished_at ?? null,
    call_sec: charge.call_sec ?? null,
    billed_sec: charge.billed_sec ?? null,
    rate_usd: charge.rate ? num(charge.rate) : null,
    cost_usd: num(charge.cost),
    currency: charge.currency ?? null,
    synced_at: syncedAt,
  }));

  for (let i = 0; i < chargeRows.length; i += 200) {
    const batch = chargeRows.slice(i, i + 200);
    const { error } = await db.from('call_charges').upsert(batch, { onConflict: 'telnyx_record_id,record_type' });
    if (error) summary.errors.push(`Storing charges: ${error.message}`);
    else summary.chargesStored += batch.length;
  }

  /*
   * Roll the lines up onto each matched call. Written a handful at a time rather than one
   * after another: a hundred-odd sequential round trips is what made a sync take half a
   * minute and leave the button spinning.
   */
  const rollup = new Map<string, { cost: number; carrierBilled: number; currency: string | null; sessionId: string | null }>();
  for (const charge of charges) {
    const callId = callIdByLeg.get(charge.id);
    if (!callId) continue;
    const entry = rollup.get(callId) || { cost: 0, carrierBilled: 0, currency: null, sessionId: null };
    entry.cost += num(charge.cost);
    if (charge.record_type === 'sip-trunking') entry.carrierBilled = num(charge.billed_sec);
    entry.currency = charge.currency ?? entry.currency;
    entry.sessionId = charge.telnyx_session_id ?? entry.sessionId;
    rollup.set(callId, entry);
  }

  const rollupEntries = Array.from(rollup.entries());
  for (let i = 0; i < rollupEntries.length; i += 10) {
    await Promise.all(
      rollupEntries.slice(i, i + 10).map(async ([callId, entry]) => {
        const row = rows.find((r) => r.id === callId);
        const { error } = await db
          .from('call_logs')
          .update({
            cost_usd: entry.cost,
            cost_currency: entry.currency,
            // The carrier leg is what Telnyx reports as the call's billed duration.
            billed_seconds: entry.carrierBilled || null,
            telnyx_synced_at: syncedAt,
            // Learning the session id here is what lets the webhook find this call later.
            ...(entry.sessionId && !row?.telnyx_call_session_id ? { telnyx_call_session_id: entry.sessionId } : {}),
          })
          .eq('id', callId);
        if (error) summary.errors.push(`Updating call ${callId}: ${error.message}`);
      }),
    );
  }

  // Recordings, attached to the same calls.
  //
  // The rows are read again first: the roll-up above wrote session ids onto them, and a
  // recording is matched by session id. Matching against the copies read before that write
  // is what left almost every recording unattached.
  const { data: refreshedRows, error: refreshError } = await db
    .from('call_logs')
    .select('id, direction, from_number, to_number, created_at, telnyx_call_control_id, telnyx_call_session_id')
    .gte('created_at', sinceIso);

  if (refreshError) summary.errors.push(`Re-reading call_logs: ${refreshError.message}`);
  const recordingRows = (refreshedRows ?? rows) as CallRow[];

  const { recordings, error: recordingError } = await listRecordings(sinceIso, untilIso);
  if (recordingError) summary.errors.push(`recordings: ${recordingError}`);
  summary.recordings = recordings.length;

  const attachable = recordings
    .map((recording) => ({ recording, match: matchCall(asRecordingRecord(recording), recordingRows, new Set()) }))
    .filter((entry) => entry.match);

  for (let i = 0; i < attachable.length; i += 10) {
    await Promise.all(
      attachable.slice(i, i + 10).map(async ({ recording, match }) => {
        const { error } = await db
          .from('call_logs')
          .update({
            telnyx_recording_id: recording.id,
            recording_duration_secs: recording.duration_millis ? Math.round(recording.duration_millis / 1000) : null,
            telnyx_synced_at: syncedAt,
            ...(recording.call_session_id && !match!.telnyx_call_session_id
              ? { telnyx_call_session_id: recording.call_session_id }
              : {}),
          })
          .eq('id', match!.id);
        if (error) summary.errors.push(`Attaching recording ${recording.id}: ${error.message}`);
        else summary.recordingsAttached += 1;
      }),
    );
  }

  return summary;
}
