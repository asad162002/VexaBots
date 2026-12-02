/**
 * Shapes and labels for the call history.
 *
 * `CallLog` is the row as the database stores it. The status vocabulary is shared so a
 * status pill is coloured the same way wherever it appears.
 */
export interface CallLog {
  id: string;
  lead_id: string | null;
  /** Set instead of lead_id when the call was to a contact in linkedin_leads. */
  linkedin_lead_id?: string | null;
  /** 'inbound' for a call that came in to the shared number. */
  direction?: 'inbound' | 'outbound' | null;
  caller_id: string;
  from_number: string;
  to_number: string;
  status: string;
  duration_seconds: number | null;
  recorded_url: string | null;
  recording_url: string | null;
  call_id: string | null;
  created_at: string;
  /** Telnyx's own id for the recording, when the call was recorded. */
  telnyx_recording_id?: string | null;
  recording_duration_secs?: number | null;
  /** The carrier leg as Telnyx billed it, from the detail records. */
  billed_seconds?: number | null;
  /** Every Telnyx line for this call, added up. */
  cost_usd?: number | string | null;
  cost_currency?: string | null;
  telnyx_synced_at?: string | null;
}

export const STATUS_COLORS: Record<string, string> = {
  answered: 'bg-green-500/20 text-green-400 border-green-500/30',
  busy: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
  no_answer: 'bg-red-500/20 text-red-400 border-red-500/30',
  voicemail: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  initiated: 'bg-background0/20 text-muted border-border/30',
  ringing: 'bg-primary/20 text-accent border-primary/30',
  disconnected: 'bg-background0/20 text-muted border-border/30',
  completed: 'bg-background0/20 text-muted border-border/30',
  default: 'bg-background0/20 text-muted border-border/30',
};

export const STATUS_LABELS: Record<string, string> = {
  answered: 'Answered',
  busy: 'Busy',
  no_answer: 'No Answer',
  voicemail: 'Voicemail',
  initiated: 'Dialing',
  ringing: 'Ringing',
  disconnected: 'Disconnected',
  completed: 'Completed',
};

export const getStatusColor = (status: string | null): string => {
  if (!status) return STATUS_COLORS.default;
  return STATUS_COLORS[status] || STATUS_COLORS.default;
};

export const getStatusLabel = (status: string | null): string => {
  if (!status) return 'Unknown';
  return STATUS_LABELS[status] || status;
};
