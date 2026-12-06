export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: string | null;
  phone_number: string | null;
  avatar_url: string | null;
  telnyx_credential_id: string | null;
  caller_id_number: string | null;
  created_at: string;
  updated_at: string;
};

export type Lead = {
  id: string;
  owner_id: string | null;
  title: string | null;
  category_name: string | null;
  categories: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  country_code: string | null;
  website: string | null;
  total_score: number | null;
  reviews_count: number | null;
  place_id: string | null;
  rank: string | null;
  is_advertisement: boolean | null;
  search_string: string | null;
  url: string | null;
  opening_hours: string | null;
  is_24_hours: boolean | null;
  permanently_closed: boolean | null;
  temporarily_closed: boolean | null;
  domain: string | null;
  owner_name: string | null;
  owner_role: string | null;
  owner_linkedin_url: string | null;
  owner_snippet: string | null;
  owner_found: boolean | null;
  apollo_phone: string | null;
  apollo_linkedin: string | null;
  apollo_employees: string | null;
  apollo_revenue: string | null;
  apollo_founded: string | null;
  apollo_description: string | null;
  apollo_tech_stack: string | null;
  apollo_keywords: string | null;
  running_google_ads: boolean | null;
  running_fb_ads: boolean | null;
  revenue_proxy: string | null;
  ad_running: boolean | null;
  no_chatbot: boolean | null;
  no_crm: boolean | null;
  no_booking_system: boolean | null;
  multi_channel_inbound: boolean | null;
  company_size_estimate: 'solo' | 'small' | 'medium' | 'large' | null;
  icp_score: number | null;
  icp_breakdown: Record<string, unknown> | null;
  status: LeadStatus;
  source: LeadSource;
  notes: string | null;
  meeting_link: string | null;
  source_details: Record<string, unknown> | null;
  last_contacted_at: string | null;
  next_follow_up_at: string | null;
  assigned_to: string | null;
  assigned_at: string | null;
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
  /**
   * Archive marker. A row with a value here is in Deleted Leads and out of every
   * active list (My Queue, dashboard, follow-ups, analytics). deleted_by and
   * deleted_reason are set when a caller removes a lead as not relevant.
   */
  deleted_at?: string | null;
  deleted_by?: string | null;
  deleted_reason?: string | null;
  lead_table?: 'leads' | 'linkedin_leads';
  /**
   * Columns that only exist on `linkedin_leads` (contacts imported or enriched by
   * Apollo). The main `leads` table has no equivalent, so these stay undefined for
   * Google Maps, manual and CSV leads.
   */
  email?: string | null;
  email_status?: string | null;
  linkedin_url?: string | null;
  linkedin_username?: string | null;
};

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'interested'
  | 'not_interested'
  | 'send_info'
  | 'meeting_booked'
  | 'dead';

export type LeadSource =
  | 'google_maps'
  | 'manual'
  | 'csv_import'
  | 'apify_n8n'
  | 'linkedin'
  | 'linkedin_owner_search'
  | 'apollo_enrichment'
  | 'other';

export const STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  interested: 'Interested',
  not_interested: 'Not Interested',
  send_info: 'Send Info',
  meeting_booked: 'Meeting Booked',
  dead: 'Dead',
};

/**
 * Console status system: each status is a complete class string (text + border +
 * tint) so callers never derive one from another. Colour carries meaning, not
 * decoration: lime is actionable, amber waiting, red blocked, cyan booked,
 * violet in-flight, grey inert.
 */
export const STATUS_COLORS: Record<LeadStatus, string> = {
  new: 'text-ink-2 border-[var(--line-2)] bg-card',
  contacted: 'text-violet border-violet/40 bg-violet/10',
  interested: 'text-lime border-lime/45 bg-lime/10',
  not_interested: 'text-red border-red/40 bg-red/10',
  send_info: 'text-amber border-amber/45 bg-amber/10',
  meeting_booked: 'text-cyan border-cyan/45 bg-cyan/10',
  dead: 'text-ink-3 border-[var(--line)] bg-card',
};

// Telnyx Call Log Types
export type CallStatus =
  | 'initiated'
  | 'ringing'
  | 'answered'
  | 'busy'
  | 'voicemail'
  | 'no_answer'
  | 'disconnected'
  | 'failed';

export type CallLog = {
  id: string;
  lead_id: string | null;
  /** Set instead of lead_id when the call was to a contact in linkedin_leads. */
  linkedin_lead_id?: string | null;
  /** 'inbound' for a call that came in to the shared number. */
  direction?: 'inbound' | 'outbound' | null;
  caller_id: string;
  from_number: string;
  to_number: string;
  status: CallStatus;
  duration_seconds: number | null;
  recorded_url: string | null;
  recording_url: string | null;
  call_id: string | null;
  telnyx_call_control_id: string | null;
  telnyx_call_session_id: string | null;
  started_at: string | null;
  ended_at: string | null;
  call_control_id: string | null;
  created_at: string;
  updated_at: string;
};
