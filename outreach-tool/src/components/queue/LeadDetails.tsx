'use client';

import { type Lead } from '@/lib/types';
import { Copy, Phone, Mail, ExternalLink, MapPin, BadgeCheck } from 'lucide-react';

interface LeadDetailsProps {
  lead: Lead;
}

export default function LeadDetails({ lead }: LeadDetailsProps) {
  const linkedinHref =
    lead.linkedin_url ||
    (lead.linkedin_username ? `https://www.linkedin.com/in/${lead.linkedin_username}` : null);

  const hasData =
    lead.icp_score !== null ||
    lead.source ||
    lead.city ||
    lead.country_code ||
    lead.postal_code ||
    lead.company_size_estimate ||
    lead.owner_name ||
    lead.owner_role ||
    lead.owner_linkedin_url ||
    lead.total_score ||
    lead.reviews_count ||
    lead.website ||
    lead.place_id ||
    lead.phone ||
    lead.email ||
    linkedinHref ||
    lead.notes;

  if (!hasData) {
    return null;
  }

  return (
    <details className="panel p-5">
      <summary className="cursor-pointer font-semibold text-foreground">Lead details</summary>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        {lead.icp_score !== null && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">ICP score</p>
            <p className="text-sm font-medium text-foreground">{lead.icp_score}</p>
          </div>
        )}
        {lead.source && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Source</p>
            <p className="text-sm font-medium text-foreground">{lead.source.replace('_', ' ')}</p>
          </div>
        )}
        {lead.city && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">City</p>
            <p className="text-sm font-medium text-foreground">{lead.city}</p>
          </div>
        )}
        {lead.country_code && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Country</p>
            <p className="text-sm font-medium text-foreground">{lead.country_code}</p>
          </div>
        )}
        {lead.postal_code && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Postal Code</p>
            <p className="text-sm font-medium text-foreground">{lead.postal_code}</p>
          </div>
        )}
        {lead.company_size_estimate && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Size</p>
            <p className="text-sm font-medium text-foreground">
              {lead.company_size_estimate.charAt(0).toUpperCase() + lead.company_size_estimate.slice(1)}
            </p>
          </div>
        )}
        {lead.phone && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Phone</p>
            <div className="flex items-center gap-2">
              <Phone className="w-3 h-3 text-muted" />
              <span className="text-sm font-medium text-foreground break-all">{lead.phone}</span>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(lead.phone!)}
                className="text-xs text-accent hover:text-accent"
                title="Copy phone"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
        {lead.email && (
          <div className="sm:col-span-2">
            <p className="text-[11px] text-ink-2 mb-1">Contact email</p>
            <div className="flex items-center gap-2 flex-wrap">
              <Mail className="w-3 h-3 text-muted" />
              <a
                href={`mailto:${lead.email}`}
                className="text-sm font-medium text-foreground break-all hover:text-accent"
              >
                {lead.email}
              </a>
              {lead.email_status === 'verified' && (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-[3px] font-bold bg-lime/10 text-lime border border-lime/30">
                  <BadgeCheck className="w-3 h-3" />
                  verified
                </span>
              )}
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(lead.email!)}
                className="text-xs text-accent hover:text-accent"
                title="Copy email"
              >
                <Copy className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
        {linkedinHref && (
          <div className="sm:col-span-2">
            <p className="text-[11px] text-ink-2 mb-1">LinkedIn profile</p>
            <a
              href={linkedinHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent hover:text-accent break-all flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              {linkedinHref}
            </a>
            {lead.linkedin_username && (
              <p className="text-[11px] text-ink-2 mt-1">Username: {lead.linkedin_username}</p>
            )}
          </div>
        )}
        {lead.owner_name && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">
              {lead.lead_table === 'linkedin_leads' ? 'Role' : 'Contact name'}
            </p>
            <p className="text-sm font-medium text-foreground">{lead.owner_name}</p>
          </div>
        )}
        {lead.owner_role && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Contact role</p>
            <p className="text-sm font-medium text-foreground">{lead.owner_role}</p>
          </div>
        )}
        {lead.website && (
          <div className="sm:col-span-2">
            <p className="text-[11px] text-ink-2 mb-1">Website</p>
            <a
              href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent hover:text-accent break-all flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              {lead.website}
            </a>
          </div>
        )}
        {lead.place_id && (
          <div className="sm:col-span-2">
            <p className="text-[11px] text-ink-2 mb-1">Google Maps</p>
            <a
              href={`https://www.google.com/maps/place/?q=place_id:${lead.place_id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent hover:text-accent break-all flex items-center gap-1"
            >
              <MapPin className="w-3 h-3" />
              {lead.url || `https://www.google.com/maps/place/?q=place_id:${lead.place_id}`}
            </a>
          </div>
        )}
        {lead.owner_linkedin_url && (
          <div className="sm:col-span-2">
            <p className="text-[11px] text-ink-2 mb-1">LinkedIn</p>
            <a
              href={lead.owner_linkedin_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent hover:text-accent break-all flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" />
              {lead.owner_linkedin_url}
            </a>
          </div>
        )}
        {lead.total_score && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Rating</p>
            <p className="text-sm font-medium text-foreground">{String(lead.total_score)}</p>
          </div>
        )}
        {lead.reviews_count && (
          <div>
            <p className="text-[11px] text-ink-2 mb-1">Reviews</p>
            <p className="text-sm font-medium text-foreground">{String(lead.reviews_count)}</p>
          </div>
        )}
      </div>
      {lead.notes && (
        <div className="mt-4 pt-4 border-t border-border">
          <p className="text-[11px] text-ink-2 mb-2">Previous notes</p>
          <p className="text-[11.5px] text-ink-2 whitespace-pre-wrap break-words">{lead.notes}</p>
        </div>
      )}
      <p className="text-[11px] text-ink-2 mt-4">Read-only. Assign and status editing are admin-only.</p>
    </details>
  );
}
