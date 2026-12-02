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
    <section className="panel">
      <div className="panel-head">
        <h2 className="text-[12px] font-bold text-foreground flex items-center gap-2">
          <Users className="w-4 h-4 text-ink-3" />
          {LINKEDIN_COHORT_LABEL.toLowerCase()}
        </h2>
        <p className="text-[11px] text-ink-2">
          no lead status, outcome read from the call log
        </p>
      </div>

      <div className="px-4 py-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center mb-4">
          <Stat icon={Users} value={summary.total} label="contacts" />
          {isAdmin && <Stat icon={UserCheck} value={summary.assigned} label="assigned" />}
          <Stat icon={Mail} value={summary.withEmail} label="with email" />
          <Stat icon={Phone} value={summary.withPhone} label="with phone" />
        </div>

        {summary.sources.length > 0 && (
          <p className="text-[11px] text-ink-2 mb-4">
            import source: {summary.sources.map((s) => `${s.label} (${s.count})`).join(', ')}
          </p>
        )}

        <h3 className="text-[11px] font-bold text-foreground mb-3">
          call outcomes
          <span className="text-[10px] text-ink-3 font-normal"> / share of logged calls</span>
        </h3>
        {summary.outcomes.length === 0 ? (
          <p className="text-[11.5px] text-ink-2">no calls logged on these contacts yet</p>
        ) : (
          <div className="space-y-3">
            {summary.outcomes.map((outcome) => (
              <div key={outcome.label}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] text-ink-2">{outcome.label}</span>
                  <span className="text-[11px] text-ink-2">
                    <span className="text-foreground">{outcome.count}</span> {outcome.percentage}%
                  </span>
                </div>
                <div className="w-full bg-card border border-border rounded-[2px] h-2">
                  <div
                    className="h-full rounded-[2px] bg-primary"
                    style={{ width: `${outcome.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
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
        <Icon className="w-3.5 h-3.5 text-ink-3" />
        <p className="text-[17px] font-bold text-foreground">{value}</p>
      </div>
      <p className="text-[10px] text-ink-3">{label}</p>
    </div>
  );
}
