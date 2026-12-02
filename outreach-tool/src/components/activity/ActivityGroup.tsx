import Link from 'next/link';
import { Clock } from 'lucide-react';
import {
  type Activity,
  type ActivityGroup,
  type LeadInfo,
  ACTIVITY_ICONS,
  ACTIVITY_COLORS,
  STATUS_COLORS,
  formatDate,
  getTimeAgo,
  ChevronDown,
  ChevronRight,
} from '@/components/activity/activity-types';

interface ActivityGroupProps {
  group: ActivityGroup;
  profiles: Record<string, { id: string; full_name?: string | null; email?: string | null; role?: string | null }>;
  leads: Record<string, LeadInfo>;
  isExpanded: boolean;
  onToggle: (id: string) => void;
}

export default function ActivityGroup({ group, profiles, leads, isExpanded, onToggle }: ActivityGroupProps) {
  const profile = profiles[group.profileId];
  const avatarText = profile?.full_name?.charAt(0) || profile?.email?.charAt(0) || '?';

  return (
    <div className="panel overflow-hidden">
      <button
        onClick={() => onToggle(group.profileId)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-card transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-[3px] bg-[var(--panel-2)] border border-border flex items-center justify-center text-[11px] font-bold text-ink-2 shrink-0">
            {avatarText}
          </div>
          <div className="text-left">
            <p className="text-[12px] font-bold text-foreground">{group.profileName}</p>
            {group.profileEmail && group.profileName !== group.profileEmail && (
              <p className="text-[11px] text-ink-2">{group.profileEmail}</p>
            )}
            <p className="text-[11px] text-ink-2 mt-0.5">
              {group.count} {group.count === 1 ? 'activity' : 'activities'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-ink-3 shrink-0">
          <span className="text-[10.5px]">{group.activities[0] && getTimeAgo(group.activities[0].created_at)}</span>
          {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </div>
      </button>

      {isExpanded && (
        <div className="border-t border-border bg-[var(--panel-2)]">
          {group.activities.map((activity) => (
            <ActivityItem key={activity.id} activity={activity} leads={leads} />
          ))}
        </div>
      )}
    </div>
  );
}

function ActivityItem({ activity, leads }: { activity: Activity; leads: Record<string, LeadInfo> }) {
  const Icon = ACTIVITY_ICONS[activity.activity_type] || Clock;
  const colorClass = ACTIVITY_COLORS[activity.activity_type] || ACTIVITY_COLORS.other;
  const lead = leads[activity.lead_id];

  // The activity row records which table the lead lives in, so a LinkedIn
  // contact must link to its own detail page rather than /dashboard/leads/:id.
  const leadHref = activity.lead_table === 'linkedin_leads'
    ? `/dashboard/linkedin-leads/${activity.lead_id}`
    : `/dashboard/leads/${activity.lead_id}`;

  return (
    <div className="px-4 py-3 border-t border-border first:border-t-0">
      <div className="flex items-start gap-3">
        <div className={`w-6 h-6 rounded-[3px] border flex items-center justify-center shrink-0 ${colorClass}`}>
          <Icon className="w-3 h-3" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className={`text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border ${colorClass}`}>
              {activity.activity_type}
            </span>
            {lead && (
              <Link
                href={leadHref}
                className="text-[11.5px] text-foreground hover:text-primary transition-colors truncate"
              >
                {lead.title || 'Untitled'}
              </Link>
            )}
            {lead && (
              <span className={`text-[9.5px] tracking-[0.12em] uppercase px-1.5 py-[1px] rounded-[3px] border ${STATUS_COLORS[lead.status] || 'bg-card text-ink-3 border-border'}`}>
                {lead.status.replace(/_/g, ' ')}
              </span>
            )}
            {activity.lead_table === 'linkedin_leads' && (
              <span className="text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border bg-violet/20 text-violet border-violet/30">
                linkedin
              </span>
            )}
          </div>
          <p className="text-[11.5px] text-ink-2 break-words mb-1">{activity.content}</p>
          {activity.outcome && (
            <p className="text-[11px] text-ink-2 mb-1">outcome: {activity.outcome}</p>
          )}
          {activity.next_follow_up_at && (
            <p className="text-[10.5px] text-amber mb-1">
              follow-up: {new Date(activity.next_follow_up_at).toLocaleDateString()}
            </p>
          )}
          <div className="flex items-center gap-3 text-[11px] text-ink-2">
            <span>{getTimeAgo(activity.created_at)}</span>
            <span>{formatDate(activity.created_at)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
