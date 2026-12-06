// Shared between the caller-facing remove flow and anything else that archives
// a lead on behalf of the person it is assigned to.
//
// The reason list is a fixed set rather than free text so the admin's archive
// is groupable: "wrong industry" is a different signal from "bad phone number".
// A free-text note rides alongside it for detail.

import { authFetch } from './auth-fetch';

export const REMOVAL_REASONS = [
  'Wrong industry or not a fit',
  'Business closed or inactive',
  'Bad or wrong contact details',
  'Duplicate lead',
  'Not the decision maker',
  'Outside target area',
  'Other',
] as const;

export type RemovalReason = (typeof REMOVAL_REASONS)[number];

export type LeadTable = 'leads' | 'linkedin_leads';

export interface RemoveLeadsInput {
  leadIds: string[];
  leadTable: LeadTable;
  reason: string;
  note?: string;
}

export type RemoveLeadsResult =
  | { ok: true; archived: number; skipped: number }
  | { ok: false; error: string };

/**
 * Archives leads the caller is assigned to. The route enforces "assigned to
 * you" on the server, so this is not a client-side permission check.
 */
export async function removeAssignedLeads(input: RemoveLeadsInput): Promise<RemoveLeadsResult> {
  try {
    const res = await authFetch('/api/leads/archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      return { ok: false, error: data?.error || 'Could not remove the lead.' };
    }
    return {
      ok: true,
      archived: typeof data?.archived === 'number' ? data.archived : 0,
      skipped: typeof data?.skipped === 'number' ? data.skipped : 0,
    };
  } catch {
    return { ok: false, error: 'Could not reach the server. Try again.' };
  }
}
