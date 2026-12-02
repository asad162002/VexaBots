# Telnyx Recordings and Call Cost, In The Tool

**Goal:** Give the admin a page that plays the call recordings Telnyx holds and shows what those calls actually cost, straight from Telnyx's own detail records, with the same date and caller filtering the rest of the tool uses.

**Architecture:** A server-side sync pulls Telnyx detail records (per-product charges) and the recordings list, matches them to `call_logs` rows, and stores both. A new admin-only page reads the stored rows for filtering and playback, and a small route hands the browser a fresh presigned recording URL on demand, so the API key never leaves the server.

**Tech stack:** Next.js 16 App Router route handlers, Supabase (Postgres + RLS), Telnyx REST v2 with the existing `TELNYX_ACCESS_TOKEN`, Tailwind on the existing theme tokens, Playwright for verification.

---

## What I verified before writing this

Measured against the live Telnyx account and the live database on 2026-12-02:

- `GET /v2/detail_records` requires `filter[record_type]`. The account has three types that make up the voice bill: `webrtc`, `sip-trunking`, `recording`. Last 7 days: 26 webrtc records billed 1920s for $0.064, 26 sip-trunking records billed 1920s for $0.160, 25 recording records billed 1920s for $0.064. Total $0.288.
- Each detail record carries `id` (the call leg id, identical across the three types for the same call), `billed_sec`, `call_sec`, `cost`, `rate`, `currency`, `direction`, `cli`, `dest_number`/`cld`, `started_at`, `finished_at`, `telnyx_session_id`, and for webrtc also `telnyx_call_control_id` (empty string for a pure WebRTC call).
- `filter[date_range]` accepts `today`, `yesterday`, `last_week`, `this_week`, `last_month`, `this_month`, and `last_N_days`. Call-control and sip-trunking records filter on `started_at`, not `created_at`. `page[size]` maxes at 50.
- `GET /v2/recordings` returns `id`, `call_control_id` (null for these calls), `call_leg_id`, `call_session_id`, `channels`, `created_at`, `duration_millis`, `from`, `to`, `status`, and `download_urls.mp3`. The account holds 48 recordings.
- The `download_urls.mp3` link is presigned S3 with `X-Amz-Expires=600`, so it must be fetched at play time, never stored.
- Billing is 60/60: a 15-second call bills 60 seconds on every line it appears in. Telnyx's help centre states they no longer offer 6-second increments, so this is not configurable.
- In our own data: 42 outbound rows and 0 of them carry a Telnyx id, so the webhook has never updated an outbound call. 29 outbound rows have a talk time totalling 802s, 13 have none, 17 are marked answered. All 32 inbound rows carry an id because our own handler wrote them.

---

## Task 1: Schema for charges and recordings

**Objective:** Store per-product Telnyx charges and the recording pointer.

**Files:**
- Create: `supabase/migrations/20261202050742_call_charges_and_recordings.sql`
- Apply the same SQL to the live project so the repo and the database agree.

```sql
-- One row per Telnyx detail record: webrtc, sip-trunking and recording each produce one
-- for the same call, and each is billed on its own line. Keeping them separate is what
-- lets the page show the bill the way Telnyx does instead of a single invented number.
create table if not exists public.call_charges (
  id uuid primary key default gen_random_uuid(),
  telnyx_record_id text not null unique,   -- detail record id, makes the sync idempotent
  call_log_id uuid references public.call_logs(id) on delete set null,
  record_type text not null,               -- webrtc | sip-trunking | recording | ...
  direction text,
  from_number text,
  to_number text,
  started_at timestamptz,
  finished_at timestamptz,
  call_sec integer,
  billed_sec integer,
  rate_usd numeric(12,6),
  cost_usd numeric(12,6),
  currency text,
  synced_at timestamptz not null default now()
);

create index if not exists call_charges_call_log_idx on public.call_charges (call_log_id);
create index if not exists call_charges_started_idx on public.call_charges (started_at);
create index if not exists call_charges_type_idx on public.call_charges (record_type);

alter table public.call_charges enable row level security;

-- Admins read the bill. Nothing member facing touches this, and writes come from the
-- sync route with the service role, which bypasses RLS.
drop policy if exists call_charges_select_admin on public.call_charges;
create policy call_charges_select_admin on public.call_charges
  for select using (public.is_admin());

alter table public.call_logs
  add column if not exists telnyx_recording_id text,
  add column if not exists recording_duration_secs integer,
  add column if not exists billed_seconds integer,   -- carrier leg, as Telnyx billed it
  add column if not exists cost_usd numeric(12,6),   -- all lines for this call
  add column if not exists cost_currency text,
  add column if not exists telnyx_synced_at timestamptz;

create index if not exists call_logs_recording_idx on public.call_logs (telnyx_recording_id)
  where telnyx_recording_id is not null;
```

**Verify:** `select count(*) from public.call_charges;` returns 0 and the new `call_logs` columns exist.

---

## Task 2: Telnyx client helpers

**Objective:** One place that knows the endpoints, filters and field names.

**Files:**
- Create: `src/lib/telnyx-api.ts`

```ts
const API = 'https://api.telnyx.com/v2';

export const CHARGE_TYPES = ['webrtc', 'sip-trunking', 'recording'] as const;

export interface TelnyxCharge {
  id: string; record_type: string; direction: string | null;
  cli: string | null; dest_number: string | null;
  started_at: string | null; finished_at: string | null;
  call_sec: number | null; billed_sec: number | null;
  rate: string | null; cost: string | null; currency: string | null;
  telnyx_session_id: string | null; telnyx_call_control_id: string | null;
}

export interface TelnyxRecording {
  id: string; call_control_id: string | null; call_leg_id: string | null;
  call_session_id: string | null; duration_millis: number | null;
  from: string | null; to: string | null; created_at: string; status: string;
  download_urls: { mp3?: string; wav?: string } | null;
}

export function telnyxConfigured(): boolean  // TELNYX_ACCESS_TOKEN present
export async function listCharges(recordType, days): Promise<TelnyxCharge[]>   // paginates, page[size]=50
export async function listRecordings(fromIso, toIso): Promise<TelnyxRecording[]>
export async function getRecordingUrl(recordingId): Promise<string | null>    // fresh presigned mp3
```

**Verify:** a throwaway node probe (deleted after) prints counts and totals matching the numbers in "What I verified" above.

---

## Task 3: Sync route

**Objective:** Pull charges and recordings, match them to `call_logs`, store both, and repair the missing Telnyx ids on outbound rows.

**Files:**
- Create: `src/app/api/telnyx/sync/route.ts`
- Create: `src/lib/telnyx-sync.ts` (pure matching logic, unit-checkable)

**Matching, in order of confidence:**
1. `call_logs.telnyx_call_control_id` equals the record's `telnyx_call_control_id`, or `telnyx_call_session_id` equals the record's `telnyx_session_id`.
2. Otherwise the newest `call_logs` row with the same digits-only `to_number`, the same direction, no Telnyx id yet, and `created_at` within 5 minutes of the record's `started_at`.

On a match, write back `telnyx_session_id`/`telnyx_call_control_id` when the row lacks them, so the webhook can find the row afterwards.

**Route behaviour:** `POST /api/telnyx/sync` with `{ days?: number }` (default 30, max 90).
- Admin only: bearer token verified, then the caller's `profiles.role` must be `admin`, else 403.
- Upsert charges on `telnyx_record_id`, then roll up per call: `billed_seconds` from the sip-trunking line, `cost_usd` as the sum of the lines, `cost_currency`.
- Upsert recordings by `id` onto the matched `call_logs` row: `telnyx_recording_id`, `recording_duration_secs`, `recording_url` left null (the URL is presigned and short lived).
- Response: `{ charges, recordings, matched, unmatched, cost, billedMinutes, syncedAt }`.
- `GET /api/telnyx/sync` returns the last sync summary for the page header.

**Verify:** call the route against the live account, then compare `sum(cost_usd)` and `sum(billed_sec)` per record type in `call_charges` with the probe output from Task 2. They must be equal.

---

## Task 4: Recording playback route

**Objective:** Hand the browser a working audio URL without exposing the API key.

**Files:**
- Create: `src/app/api/recordings/[callLogId]/route.ts`

Admin only, bearer verified the same way as Task 3. Looks up the `call_logs` row, takes `telnyx_recording_id`, asks Telnyx for a fresh presigned mp3, returns `{ url, expiresInSeconds: 600, durationSeconds }`. 404 when the call has no recording. The page sets that URL on an `<audio>` element.

**Verify:** fetch the route as an admin and `curl -I` the returned URL; expect HTTP 200 and `content-type: audio/mpeg`.

---

## Task 5: Webhook repairs the outbound link

**Objective:** Stop depending on the browser for outbound call facts.

**Files:**
- Modify: `src/app/api/webhooks/telnyx/route.ts` (the `call.initiated`, `call.ringing`, `call.answered` and `call.hangup` cases)

When no row matches by `telnyx_call_control_id`, adopt the newest unmatched row for the same digits-only `to` number, created within the last 5 minutes, and write the control id and session id onto it. Then the existing logic (status, `started_at`, `duration_seconds`) updates a real row, so a call survives a closed tab. Keep the browser's PATCH as it is; it becomes a fast path rather than the only path.

**Verify:** unit-level check of the matcher with fixture payloads, then a real call by Asad to confirm the row gains an id and a server-measured duration.

---

## Task 6: Chart learns billed time and cost

**Objective:** The dialer's chart can show talk time, billed time or cost for the same filter.

**Files:**
- Modify: `src/components/calls/chart-buckets.ts` (generalise `seconds` to a numeric `value`; keep `formatDuration`)
- Modify: `src/components/calls/CallMinutesChart.tsx` (add a `metric` prop: `talk | billed | cost`)
- Modify: `src/app/dashboard/calls/page.tsx` (metric switch, and read the synced columns)

Talk time stays `duration_seconds`; billed time uses `billed_seconds`; cost uses `cost_usd`. Bucketing rules do not change, so the existing verification script must still pass with the refactor.

**Verify:** re-run the bucketing check against the live rows for all three metrics.

---

## Task 7: The recordings and cost page

**Objective:** One admin page: what was said, and what it cost.

**Files:**
- Create: `src/app/dashboard/recordings/page.tsx`
- Create: `src/components/recordings/CostSummary.tsx`, `src/components/recordings/RecordingRow.tsx`
- Modify: `src/app/dashboard/layout.tsx` (sidebar entry, admin only, plus `adminOnlyPaths`)

Layout, top to bottom:
1. Header with the range in words and a **Sync from Telnyx** button showing when the data was last pulled.
2. Cost cards: total cost, talk time, billed minutes (carrier leg), calls, connected, average cost per connected call.
3. Cost by line: WebRTC, SIP trunk, Recording, each with its minutes, cost and share.
4. Cost per day: bars over the selected range.
5. Per caller: calls, talk minutes, billed minutes, cost, cost per connected call, so waste is visible.
6. Recordings: filters (single day, Today / Yesterday / Last 7 days / All time, From / To, caller, direction, search over lead name and number, a "connected only" toggle), then rows with date, lead link, caller, numbers, talk and billed duration, cost, and a Play button that fetches a fresh URL and plays inline, plus Download. Paged 50 at a time with the existing `Pagination` component.

Auto-sync on load when the last sync is older than 15 minutes, silently, so the page is never stale.

**Verify:** throwaway Playwright spec against the running dev server with a seeded fixture, asserting the filters change the rows, the cost totals match the database sums, and a Play button issues the recording request. Delete the spec after.

---

## Task 8: Wiring, docs, commit

**Objective:** Land it cleanly.

- Sidebar: `Call Recordings` (admin only) between Call Dialer and Deleted Leads.
- Add `/dashboard/recordings` to `adminOnlyPaths` in the layout.
- Note in `AGENTS.md` that Telnyx charges live in `call_charges` and that the sync is manual/auto on page load.
- `npx tsc --noEmit`, ESLint on changed files compared with the pre-change baseline, `npm run test` for the specs that are not already broken by stale credentials.
- Commit in stages, push to main.

---

## Risks and open questions

- **Recording storage cost.** Recording is billed at $0.002/min on every recorded call. If Asad does not listen to them, turning it off saves about 22% of the per-minute cost. The page makes the number visible; the switch is in the Telnyx portal, not our code.
- **Telnyx rate limits.** The sync is bounded (max 90 days, 50 rows per page) and runs on demand, so it stays well inside light-endpoint limits. If it ever 429s, back off and retry once.
- **Matching confidence.** Number plus time window can, in theory, attach a charge to the wrong row when the same number is dialed twice within 5 minutes. The Telnyx leg id is the tiebreaker and is written back on first match, so repeat syncs converge. Unmatched charges are still stored and counted in totals, and the response reports how many were unmatched.
- **Presigned URL expiry.** 600 seconds. The page fetches a fresh URL each time Play is pressed, so an open tab left overnight plays fine.
- **Open question:** should the dialer page's chart default to talk time or billed time? Default talk time (what the caller did), with billed and cost one click away.
