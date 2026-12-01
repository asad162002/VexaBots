import { type LinkedInSummary, LINKEDIN_COHORT_LABEL } from '@/components/dashboard/analytics-types';
import { Mail, Phone, Users, UserCheck } from 'lucide-react';

interface LinkedInContactsCardProps {
  summary: LinkedInSummary;
  isAdmin: boolean;
}

/**
 * The LinkedIn half of the analytics page.
 *
 * `leads` (Google Maps, manual, CSV) carries a `status`, so those leads get the funnel
 * and the status bars. `linkedin_leads` does not, so the LinkedIn cohort is reported on
 * what it does have: how many contacts there are, how reachable they are, and what the
 * call log says happened on them.
 */
export default function LinkedInContactsCard({ summary, isAdmin }: LinkedInContactsCardProps) {
  if (summary.total === 0) return null;

  return (
    <section className="bg-secondary border border-border rounded-xl p-5">
      <h2 className="text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
        <Users className="w-5 h-5 text-muted" />
        {LINKEDIN_COHORT_LABEL}
      </h2>
      <p className="text-xs text-muted mb-4">
        Contacts imported through the LinkedIn pipeline. They carry no lead status, so their
        outcome is read from the call log.
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center mb-4">
        <Stat icon={Users} value={summary.total} label="Contacts" />
        {isAdmin && <Stat icon={UserCheck} value={summary.assigned} label="Assigned" />}
        <Stat icon={Mail} value={summary.withEmail} label="With Email" />
        <Stat icon={Phone} value={summary.withPhone} label="With Phone" />
      </div>

      {summary.sources.length > 0 && (
        <p className="text-xs text-muted mb-4">
          Import source: {summary.sources.map((s) => `${s.label} (${s.count})`).join(', ')}
        </p>
      )}

      <h3 className="text-sm font-medium text-foreground mb-3">
        Call Outcomes
        <span className="text-xs text-muted font-normal"> (share of logged calls)</span>
      </h3>
      {summary.outcomes.length === 0 ? (
        <p className="text-xs text-muted">No calls logged on these contacts yet.</p>
      ) : (
        <div className="space-y-3">
          {summary.outcomes.map((outcome) => (
            <div key={outcome.label}>
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm text-muted">{outcome.label}</span>
                <span className="text-sm text-muted">
                  {outcome.count} ({outcome.percentage}%)
                </span>
              </div>
              <div className="w-full bg-card rounded-full h-2">
                <div
                  className="h-2 rounded-full bg-primary"
                  style={{ width: `${outcome.percentage}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: number;
  label: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-center gap-1.5">
        <Icon className="w-4 h-4 text-muted" />
        <p className="text-xl font-bold text-foreground">{value}</p>
      </div>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}
