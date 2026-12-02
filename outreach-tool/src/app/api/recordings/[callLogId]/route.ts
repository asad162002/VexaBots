import { NextResponse, type NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/api-auth';
import { getRecordingUrl } from '@/lib/telnyx-api';

// GET /api/recordings/:callLogId — a playable link for one call's recording.
//
// Admin only. The link Telnyx hands back is presigned and expires in ten minutes, so it is
// minted on demand and never stored: the page asks for it the moment play is pressed, and
// the API key stays on the server.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ callLogId: string }> },
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const { callLogId } = await params;

  const { data: call, error } = await auth.db
    .from('call_logs')
    .select('id, telnyx_recording_id, recording_duration_secs, to_number, from_number, created_at')
    .eq('id', callLogId)
    .single();

  if (error || !call) {
    return NextResponse.json({ error: 'Call not found.' }, { status: 404 });
  }

  if (!call.telnyx_recording_id) {
    return NextResponse.json(
      { error: 'No recording is attached to this call. Run a sync, or the call was not recorded.' },
      { status: 404 },
    );
  }

  const { url, error: urlError } = await getRecordingUrl(call.telnyx_recording_id);
  if (urlError || !url) {
    return NextResponse.json({ error: urlError || 'Telnyx returned no audio for this recording.' }, { status: 502 });
  }

  return NextResponse.json({
    url,
    expiresInSeconds: 600,
    durationSeconds: call.recording_duration_secs ?? null,
  });
}
