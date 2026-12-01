import { type Lead, type LeadStatus } from '@/lib/types';

export type { Lead, LeadStatus };

export interface ActivityEntry {
  id: string;
  action: string;
  description: string;
  timestamp: string;
}

export interface ConversionFunnel {
  total: number;
  new: number;
  contacted: number;
  interested: number;
  send_info: number;
  meeting_booked: number;
  dead: number;
  not_interested: number;
}

export interface MemberStats {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  leads_assigned: number;
  leads_by_status: Record<LeadStatus, number>;
  total_leads: number;
  funnel: ConversionFunnel;
  /**
   * Contacts from `linkedin_leads` assigned to this member. Kept out of
   * `leads_assigned` because those contacts have no status column, so adding them
   * there would inflate the denominator of every funnel percentage.
   */
  linkedin_assigned: number;
}

/**
 * A contact from `linkedin_leads`.
 *
 * The table has no `status` column, which is why LinkedIn contacts never appear in
 * the status funnel: the only record of what happened on a call is the activity row
 * written by `log_call_outcome`.
 */
export interface LinkedInContact {
  id: string;
  lead_name: string | null;
  title: string | null;
  email: string | null;
  email_status: string | null;
  phone: string | null;
  source: string | null;
  assigned_to: string | null;
  assigned_at: string | null;
  created_at: string;
}

export interface CountedBucket {
  label: string;
  count: number;
  percentage: number;
}

export interface LinkedInSummary {
  total: number;
  assigned: number;
  withEmail: number;
  withPhone: number;
  sources: CountedBucket[];
  outcomes: CountedBucket[];
}

/** Grouping used for the LinkedIn cohort in the source distribution. */
export const LINKEDIN_COHORT_LABEL = 'LinkedIn contacts';

const toBuckets = (counts: Record<string, number>, total: number): CountedBucket[] =>
  Object.entries(counts)
    .map(([label, count]) => ({
      label,
      count,
      percentage: total > 0 ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

export const computeLinkedInSummary = (
  contacts: LinkedInContact[],
  callOutcomes: string[] = [],
): LinkedInSummary => {
  const sourceCounts: Record<string, number> = {};
  const outcomeCounts: Record<string, number> = {};
  let assigned = 0;
  let withEmail = 0;
  let withPhone = 0;

  contacts.forEach((contact) => {
    if (contact.assigned_to) assigned += 1;
    if (contact.email?.trim()) withEmail += 1;
    if (contact.phone?.trim()) withPhone += 1;
    const key = contact.source?.trim() || 'unknown';
    sourceCounts[key] = (sourceCounts[key] || 0) + 1;
  });

  callOutcomes.forEach((label) => {
    const key = label?.trim() || 'No outcome recorded';
    outcomeCounts[key] = (outcomeCounts[key] || 0) + 1;
  });

  return {
    total: contacts.length,
    assigned,
    withEmail,
    withPhone,
    sources: toBuckets(sourceCounts, contacts.length),
    outcomes: toBuckets(outcomeCounts, callOutcomes.length),
  };
};

export interface StatusDistribution {
  status: LeadStatus;
  count: number;
  percentage: number;
}

export interface SourceDistribution {
  source: string;
  count: number;
  percentage: number;
}

export interface LeadWithDetails {
  id: string;
  title: string;
  status: LeadStatus;
  source: string | null;
  category_name: string | null;
  assigned_to: string | null;
  assigned_at: string | null;
  assigned_by: string | null;
  updated_at: string | null;
}

export const STATUS_LABELS_DISPLAY: Record<LeadStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  interested: 'Interested',
  not_interested: 'Not Interested',
  send_info: 'Send Info',
  meeting_booked: 'Meeting Booked',
  dead: 'Dead',
};

export const STATUS_COLORS: Record<LeadStatus, string> = {
  new: 'bg-muted',
  contacted: 'bg-accent',
  interested: 'bg-green-400',
  not_interested: 'bg-red-400',
  send_info: 'bg-yellow-400',
  meeting_booked: 'bg-purple-400',
  dead: 'bg-muted',
};

export const SOURCE_LABELS: Record<string, string> = {
  google_maps: 'Google Maps',
  manual: 'Manual',
  csv_import: 'CSV Import',
  apify_n8n: 'Apify/n8n',
  linkedin: 'LinkedIn',
  other: 'Other',
};

export const FUNNEL_STEPS = [
  { key: 'total', label: 'Total Leads' },
  { key: 'new', label: 'New', color: 'text-muted' },
  { key: 'contacted', label: 'Contacted', color: 'text-accent' },
  { key: 'interested', label: 'Interested', color: 'text-green-400' },
  { key: 'send_info', label: 'Send Info', color: 'text-yellow-400' },
  { key: 'meeting_booked', label: 'Meeting Booked', color: 'text-purple-400' },
  { key: 'not_interested', label: 'Not Interested', color: 'text-red-400' },
  { key: 'dead', label: 'Dead', color: 'text-muted' },
];

export const EMPTY_STATUS: Record<LeadStatus, number> = {
  new: 0, contacted: 0, interested: 0, not_interested: 0,
  send_info: 0, meeting_booked: 0, dead: 0
};

export const computeFunnel = (leads: LeadWithDetails[]): ConversionFunnel => {
  const funnel: ConversionFunnel = {
    total: leads.length, new: 0, contacted: 0, interested: 0,
    send_info: 0, meeting_booked: 0, dead: 0, not_interested: 0,
  };
  leads.forEach((lead) => {
    const status = lead.status as LeadStatus;
    if (status in funnel) {
      funnel[status] = (funnel[status] as number) + 1;
    }
  });
  return funnel;
};
