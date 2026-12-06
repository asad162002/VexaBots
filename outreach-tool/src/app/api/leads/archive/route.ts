import { NextResponse, type NextRequest } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// POST /api/leads/archive — remove a lead from the caller's queue.
//
// Body: { leadIds: string[], leadTable: 'leads' | 'linkedin_leads',
//         reason: string, note?: string }
//
// This is the caller-facing delete. The lead is archived rather than erased:
// deleted_at moves it out of My Queue, the dashboard, follow-ups and analytics,
// and into Deleted Leads, where an admin can restore it. The person who removed
// it and the reason they picked are stored on the row and written to the
// activity feed, so the admin can see which leads were wrong for which caller.
//
// A caller may only archive a lead assigned to them. That check cannot live in
// the browser, and RLS on linkedin_leads is still wide open for updates, so the
// operation runs here with the service role after an explicit ownership check.

const LEAD_TABLES = ['leads', 'linkedin_leads'] as const;
type LeadTable = (typeof LEAD_TABLES)[number];

const MAX_PER_REQUEST = 50;
const MAX_REASON_LENGTH = 120;
const MAX_NOTE_LENGTH = 500;

interface LeadRow {
  id: string;
  assigned_to: string | null;
  deleted_at: string | null;
}

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

async function requireUser(request: NextRequest, db: SupabaseClient) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return { error: 'Authentication required.', status: 401 } as const;
  }

  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user) {
    return { error: 'Invalid session.', status: 401 } as const;
  }

  const { data: profile } = await db
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single();

  return { userId: user.id, isAdmin: profile?.role === 'admin' } as const;
}

export async function POST(request: NextRequest) {
  const db = serviceClient();
  if (!db) {
    return NextResponse.json({ error: 'Server not configured.' }, { status: 500 });
  }

  const auth = await requireUser(request, db);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const body = await request.json().catch(() => ({}));
  const leadIds: unknown = body?.leadIds;
  const leadTable: unknown = body?.leadTable;
  const reason: unknown = body?.reason;
  const note: unknown = body?.note;

  if (!Array.isArray(leadIds) || leadIds.length === 0) {
    return NextResponse.json({ error: 'leadIds must be a non-empty array.' }, { status: 400 });
  }
  if (!LEAD_TABLES.includes(leadTable as LeadTable)) {
    return NextResponse.json({ error: 'leadTable must be leads or linkedin_leads.' }, { status: 400 });
  }
  if (typeof reason !== 'string' || !reason.trim() || reason.length > MAX_REASON_LENGTH) {
    return NextResponse.json({ error: 'Pick a reason for removing the lead.' }, { status: 400 });
  }
  if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > MAX_NOTE_LENGTH)) {
    return NextResponse.json({ error: 'The note is too long.' }, { status: 400 });
  }

  const ids = [...new Set(leadIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (ids.length === 0) {
    return NextResponse.json({ error: 'leadIds contains no valid ids.' }, { status: 400 });
  }
  if (ids.length > MAX_PER_REQUEST) {
    return NextResponse.json({ error: `Too many leads at once (${ids.length}).` }, { status: 400 });
  }

  const table = leadTable as LeadTable;

  const { data: rows, error: readError } = await db
    .from(table)
    .select('id, assigned_to, deleted_at')
    .in('id', ids);

  if (readError) {
    console.error('Failed to read leads before archiving:', readError);
    return NextResponse.json({ error: 'Could not read the leads.' }, { status: 500 });
  }

  const found = (rows ?? []) as LeadRow[];

  // One lead the caller does not own rejects the whole batch. Silently skipping
  // it would hide a client bug or an attempt to remove someone else's lead.
  const notOwned = found.filter((row) => !auth.isAdmin && row.assigned_to !== auth.userId);
  if (notOwned.length > 0) {
    return NextResponse.json(
      { error: 'You can only remove leads assigned to you.' },
      { status: 403 },
    );
  }

  const targets = found.filter((row) => row.deleted_at === null).map((row) => row.id);
  const skipped = found.length - targets.length;

  if (targets.length === 0) {
    return NextResponse.json({ success: true, archived: 0, skipped });
  }

  const trimmedReason = reason.trim();
  const trimmedNote = typeof note === 'string' ? note.trim() : '';

  const { data: archived, error: archiveError } = await db
    .from(table)
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: auth.userId,
      deleted_reason: trimmedReason,
    })
    .in('id', targets)
    .is('deleted_at', null)
    .select('id');

  if (archiveError) {
    console.error('Failed to archive leads:', archiveError);
    return NextResponse.json({ error: 'Could not remove the lead.' }, { status: 500 });
  }

  const archivedIds = (archived ?? []).map((row: { id: string }) => row.id);

  // The activity is what the admin reads to see which leads were wrong for
  // which caller. Written after the archive so a failure here cannot leave a
  // lead marked as removed without a reason attached to it.
  const content = `Marked lead as not relevant: ${trimmedReason}${trimmedNote ? `. Note: ${trimmedNote}` : ''}`;
  const { error: activityError } = await db.from('lead_activities').insert(
    archivedIds.map((id) => ({
      lead_id: id,
      profile_id: auth.userId,
      activity_type: 'other',
      content,
      lead_table: table,
    })),
  );

  if (activityError) {
    console.error('Lead removed but activity insert failed:', activityError);
    return NextResponse.json({
      removed: true,
      archived: archivedIds.length,
      warning: 'Lead was removed but the activity log could not be written.',
    });
  }

  return NextResponse.json({
    success: true,
    archived: archivedIds.length,
    skipped,
  });
}
