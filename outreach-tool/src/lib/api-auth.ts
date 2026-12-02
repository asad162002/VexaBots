import { NextResponse, type NextRequest } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Admin gate for the cost and recording routes.
 *
 * These routes read the Telnyx bill and hand out audio URLs, so the role is checked on the
 * server against the database rather than trusted from the client. The service role client
 * is used for the check itself because it has to read a profile that RLS would otherwise
 * narrow to the caller anyway.
 */
export async function requireAdmin(
  request: NextRequest,
): Promise<{ ok: true; userId: string; db: SupabaseClient } | { ok: false; response: NextResponse }> {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) {
    return { ok: false, response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return { ok: false, response: NextResponse.json({ error: 'Server not configured.' }, { status: 500 }) };
  }

  const db = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user) {
    return { ok: false, response: NextResponse.json({ error: 'Invalid session.' }, { status: 401 }) };
  }

  const { data: profile } = await db.from('profiles').select('role').eq('id', user.id).single();
  if (profile?.role !== 'admin') {
    return { ok: false, response: NextResponse.json({ error: 'Admin only.' }, { status: 403 }) };
  }

  return { ok: true, userId: user.id, db };
}
