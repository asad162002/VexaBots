/**
 * Telnyx REST v2, the parts this app needs: what a call cost, and the audio of the call.
 *
 * Every call is billed on more than one line. A browser call to a PSTN number produces a
 * `webrtc` record for the browser interface, a `sip-trunking` record for the carrier leg,
 * and a `recording` record when recording is on, each with its own billed seconds and its
 * own cost. Detail records are therefore stored one per line rather than summed here: the
 * page shows the bill the way Telnyx does.
 *
 * Verified against the live account on 2026-12-02: detail records carry `billed_sec`,
 * `call_sec`, `cost`, `rate`, `currency`, `started_at`, `finished_at`, `telnyx_session_id`
 * and, on webrtc records, `telnyx_call_control_id`. `page[size]` maxes at 50, and
 * `filter[record_type]` is required. A recording's `download_urls.mp3` is a presigned S3
 * link that expires in 600 seconds, so it is fetched at play time and never stored.
 */

const API_BASE = 'https://api.telnyx.com/v2';

/** The record types that make up the voice bill on this account. */
export const CHARGE_TYPES = ['webrtc', 'sip-trunking', 'recording'] as const;
export type ChargeType = (typeof CHARGE_TYPES)[number];

/** Telnyx caps a page at 50; this is a safety net, not a paging size to tune. */
const PAGE_SIZE = 50;
const MAX_PAGES = 40;

export interface TelnyxCharge {
  id: string;
  record_type: string;
  direction: string | null;
  cli: string | null;
  dest_number: string | null;
  cld: string | null;
  started_at: string | null;
  finished_at: string | null;
  call_sec: number | null;
  billed_sec: number | null;
  rate: string | null;
  cost: string | null;
  currency: string | null;
  telnyx_session_id: string | null;
  telnyx_call_control_id: string | null;
}

export interface TelnyxRecording {
  id: string;
  call_control_id: string | null;
  call_leg_id: string | null;
  call_session_id: string | null;
  duration_millis: number | null;
  from: string | null;
  to: string | null;
  created_at: string;
  status: string;
  download_urls: { mp3?: string; wav?: string } | null;
}

export const telnyxConfigured = () => !!process.env.TELNYX_ACCESS_TOKEN;

const authHeaders = () => ({
  Authorization: `Bearer ${process.env.TELNYX_ACCESS_TOKEN}`,
  Accept: 'application/json',
});

/** One GET with a single retry when Telnyx rate limits us. */
async function getJson<T>(path: string): Promise<{ data: T | null; error: string | null }> {
  if (!telnyxConfigured()) {
    return { data: null, error: 'TELNYX_ACCESS_TOKEN is not set on the server.' };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(`${API_BASE}${path}`, { headers: authHeaders(), cache: 'no-store' });

    if (res.status === 429 && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      continue;
    }

    if (!res.ok) {
      const body = await res.text();
      return { data: null, error: `Telnyx ${res.status}: ${body.slice(0, 200)}` };
    }

    return { data: (await res.json()) as T, error: null };
  }

  return { data: null, error: 'Telnyx rate limited the request twice.' };
}

interface PagedResponse<T> {
  data: T[];
  meta?: { total_pages?: number; page_number?: number };
}

/**
 * Detail records for one product line, newest window first.
 *
 * Call-control and sip-trunking records filter on `started_at` rather than `created_at`,
 * so the relative `date_range` filter is used instead of an absolute one: it means the
 * same thing for every record type.
 */
export async function listCharges(recordType: ChargeType, days: number): Promise<{ charges: TelnyxCharge[]; error: string | null }> {
  const charges: TelnyxCharge[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const path =
      `/detail_records?filter[record_type]=${recordType}` +
      `&filter[date_range]=last_${Math.max(1, Math.round(days))}_days` +
      `&sort=-started_at&page[number]=${page}&page[size]=${PAGE_SIZE}`;

    const { data, error } = await getJson<PagedResponse<TelnyxCharge>>(path);
    if (error) return { charges, error };
    if (!data?.data?.length) break;

    charges.push(...data.data);
    if (!data.meta?.total_pages || page >= data.meta.total_pages) break;
  }

  return { charges, error: null };
}

/** Recordings created inside a window, so the sync can find the audio for recent calls. */
export async function listRecordings(fromIso: string, toIso: string): Promise<{ recordings: TelnyxRecording[]; error: string | null }> {
  const recordings: TelnyxRecording[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const path =
      `/recordings?filter[created_at][gte]=${encodeURIComponent(fromIso)}` +
      `&filter[created_at][lte]=${encodeURIComponent(toIso)}` +
      `&page[number]=${page}&page[size]=${PAGE_SIZE}`;

    const { data, error } = await getJson<PagedResponse<TelnyxRecording>>(path);
    if (error) return { recordings, error };
    if (!data?.data?.length) break;

    recordings.push(...data.data);
    if (!data.meta?.total_pages || page >= data.meta.total_pages) break;
  }

  return { recordings, error: null };
}

/**
 * A playable URL for one recording, minted now.
 *
 * The link Telnyx returns is presigned and expires in ten minutes, so it is never stored:
 * the page asks for it at the moment the play button is pressed.
 */
export async function getRecordingUrl(recordingId: string): Promise<{ url: string | null; error: string | null }> {
  const { data, error } = await getJson<{ data: TelnyxRecording }>(`/recordings/${recordingId}`);
  if (error) return { url: null, error };

  const url = data?.data?.download_urls?.mp3 || data?.data?.download_urls?.wav || null;
  if (!url) return { url: null, error: 'That recording has no downloadable audio yet.' };

  return { url, error: null };
}

/** Digits only, for matching a Telnyx number against ours. */
export const digitsOnly = (value: string | null | undefined) => (value || '').replace(/\D/g, '');
