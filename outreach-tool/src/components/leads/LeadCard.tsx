import Link from 'next/link';
import { Phone } from 'lucide-react';
import { STATUS_LABELS, STATUS_COLORS, type Lead } from '@/lib/types';

interface LeadCardProps {
  lead: Lead;
  isSelected: boolean;
  toggleItem: (id: string) => void;
}

/**
 * A lead row in the console list. Calling lives in My Queue only, so this row
 * offers no dial action; the phone number is copy-to-clipboard.
 */
export default function LeadCard({ lead, isSelected, toggleItem }: LeadCardProps) {
  return (
    <Link
      href={`/dashboard/leads/${lead.id}`}
      className={`block bg-secondary border rounded-[3px] px-4 py-3 transition-colors group relative ${
        isSelected
          ? 'border-primary/50 bg-primary/5'
          : 'border-border hover:bg-card hover:border-[var(--line-2)]'
      }`}
    >
      {isSelected && <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-primary" />}
      <div className="flex items-start gap-3">
        {/* Checkbox */}
        <div
          className="mt-0.5 w-4 h-4 flex items-center justify-center cursor-pointer shrink-0"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleItem(lead.id);
          }}
        >
          {isSelected ? (
            <div className="w-4 h-4 bg-primary rounded-[3px] flex items-center justify-center">
              <svg className="w-3 h-3 text-primary-foreground" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
          ) : (
            <div className="w-4 h-4 border border-[var(--line-2)] rounded-[3px]" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <LeadCardContent lead={lead} />
        </div>

        <div className="shrink-0 flex items-center gap-1.5 text-ink-3">
          {lead.website && (
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
          )}
          <svg className="w-4 h-4 group-hover:text-primary transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </div>
      </div>
    </Link>
  );
}

function LeadCardContent({ lead }: { lead: Lead }) {
  return (
    <>
      <div className="flex items-center gap-2 mb-1.5 flex-wrap">
        <h3 className="font-bold text-foreground text-[13.5px] truncate">
          {lead.title || 'Untitled Business'}
        </h3>
        <span
          className={`text-[9.5px] tracking-[0.12em] uppercase px-2 py-[3px] rounded-[3px] border ${
            STATUS_COLORS[lead.status]
          }`}
        >
          {STATUS_LABELS[lead.status]}
        </span>
        {lead.icp_score !== null && (
          <span className="text-[10.5px] text-ink-2 bg-card border border-border px-2 py-[3px] rounded-[3px]">
            ICP <span className="text-foreground font-bold">{lead.icp_score}</span>
          </span>
        )}
        {lead.category_name && (
          <span className="text-[10.5px] text-ink-2 bg-card border border-border px-2 py-[3px] rounded-[3px]">
            {lead.category_name}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
        {lead.owner_name && (
          <span className="text-ink-3">
            owner <span className="text-ink-2">{lead.owner_name}</span>
          </span>
        )}
        {lead.phone && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              navigator.clipboard.writeText(lead.phone!);
            }}
            className="text-ink-2 hover:text-primary flex items-center gap-1 text-left transition-colors"
            title="Click to copy phone"
          >
            <Phone className="w-3 h-3" />
            {lead.phone}
          </button>
        )}
        {lead.city && <span className="text-ink-3">{lead.city}</span>}
      </div>

      <div className="flex items-center gap-3 mt-2 text-[11px] text-ink-2">
        {lead.total_score && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-amber" />
            {lead.total_score} ({lead.reviews_count || 0} reviews)
          </span>
        )}
        {lead.source && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan" />
            {lead.source.replace('_', ' ')}
          </span>
        )}
        {lead.assigned_to && (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-violet" />
            assigned
          </span>
        )}
        {lead.created_at && <span>added {new Date(lead.created_at).toLocaleDateString()}</span>}
      </div>
    </>
  );
}
