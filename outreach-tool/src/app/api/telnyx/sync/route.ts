import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/api-auth';
import { syncTelnyxCalls } from '@/lib/telnyx-sync';
import { telnyxConfigured } from '@/lib/telnyx-api';

// POST /api/telnyx/sync — pull what Telnyx charged and recorded, and attach it to our calls.
// Admin only: this reads the account's bill.
//
// Body: { days?: number }  (default 30, capped at 90 by the sync itself)
// The sync is idempotent, so re-running a window updates rather than duplicates.
export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  if (!telnyxConfigured()) {
    return NextResponse.json(
      { error: 'TELNYX_ACCESS_TOKEN is not set on the server, so Telnyx cannot be read.' },
      { status: 500 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const days = Number((body as { days?: number })?.days) || 30;

  const summary = await syncTelnyxCalls(auth.db, days);
  return NextResponse.json(summary);
}

// GET /api/telnyx/sync — what was pulled last time, so the page can say how fresh it is
// without syncing again.
export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const { data: charges, error } = await auth.db
    .from('call_charges')
    .select('record_type, billed_sec, cost_usd, synced_at')
    .order('synced_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = (charges ?? []) as Array<{ record_type: string; billed_sec: number | null; cost_usd: number | null; synced_at: string }>;
  const byLine: Record<string, { charges: number; billedSeconds: number; costUsd: number }> = {};
  let billedSeconds = 0;
  let costUsd = 0;

  rows.forEach((row) => {
    const line = (byLine[row.record_type] ||= { charges: 0, billedSeconds: 0, costUsd: 0 });
    line.charges += 1;
    line.billedSeconds += row.billed_sec || 0;
    line.costUsd += Number(row.cost_usd || 0);
    billedSeconds += row.billed_sec || 0;
    costUsd += Number(row.cost_usd || 0);
  });

  const { count: recordingCount } = await auth.db
    .from('call_logs')
    .select('id', { count: 'exact', head: true })
    .not('telnyx_recording_id', 'is', null);

  return NextResponse.json({
    lastSyncedAt: rows[0]?.synced_at ?? null,
    charges: rows.length,
    billedSeconds,
    costUsd,
    recordingCount: recordingCount ?? 0,
    byLine,
    telnyxConfigured: telnyxConfigured(),
  });
}
