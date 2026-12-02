-- Charges and recordings, from Telnyx's own records.
--
-- Telnyx bills a browser call on three lines: the WebRTC interface, the SIP trunk that
-- carries it, and the recording when recording is on. Each produces its own detail record
-- for the same call leg, each with its own billed seconds and cost. They are stored one
-- row each so the tool can show the bill the way Telnyx does, rather than a single
-- invented number that matches neither.
--
-- Applied to the live project on 2026-12-02. This file is committed so the repo and the
-- database agree.

create table if not exists public.call_charges (
  id uuid primary key default gen_random_uuid(),
  -- The three lines of one call share a leg id, so the record id alone is not unique: the
  -- key is the leg plus the product line it was billed under.
  telnyx_record_id text not null,
  record_type text not null,               -- webrtc | sip-trunking | recording | ...
  call_log_id uuid references public.call_logs(id) on delete set null,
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
  synced_at timestamptz not null default now(),
  unique (telnyx_record_id, record_type)
);

create index if not exists call_charges_call_log_idx on public.call_charges (call_log_id);
create index if not exists call_charges_started_idx on public.call_charges (started_at);
create index if not exists call_charges_type_idx on public.call_charges (record_type);

alter table public.call_charges enable row level security;

-- Admins read the bill. Nothing member facing touches this table, and the only writer is
-- the sync route running with the service role, which bypasses RLS.
drop policy if exists call_charges_select_admin on public.call_charges;
create policy call_charges_select_admin on public.call_charges
  for select using (public.is_admin());

-- Rolled-up figures on the call itself, so a list or a chart does not have to join.
alter table public.call_logs
  add column if not exists telnyx_recording_id text,
  add column if not exists recording_duration_secs integer,
  add column if not exists billed_seconds integer,   -- the carrier leg, as Telnyx billed it
  add column if not exists cost_usd numeric(12,6),   -- every line for this call, summed
  add column if not exists cost_currency text,
  add column if not exists telnyx_synced_at timestamptz;

create index if not exists call_logs_recording_idx on public.call_logs (telnyx_recording_id)
  where telnyx_recording_id is not null;
