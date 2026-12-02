import { type MemberStats, type LeadStatus, STATUS_LABELS_DISPLAY, STATUS_COLORS } from '@/components/dashboard/analytics-types';
import type { ConversionFunnel } from '@/components/dashboard/analytics-types';
import { Phone, Calendar, Users } from 'lucide-react';

interface TeamPerformanceCardProps {
  member: MemberStats;
  allFunnelData: ConversionFunnel;
}

export default function TeamPerformanceCard({ member, allFunnelData }: TeamPerformanceCardProps) {
  const hasLeads = member.leads_assigned > 0;
  const calledCount = member.funnel.contacted + member.funnel.interested + member.funnel.send_info + member.funnel.meeting_booked;
  const bookedCount = member.funnel.meeting_booked;
  const conversionRate = hasLeads
    ? Math.round(
        ((member.funnel.meeting_booked +
          member.funnel.interested +
          member.funnel.send_info) /
          member.leads_assigned) *
          100
      )
    : 0;

  return (
    <div className="panel p-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-7 h-7 rounded-[3px] bg-[var(--panel-2)] border border-border flex items-center justify-center text-[11px] font-bold text-ink-2 flex-shrink-0">
          {member.full_name
            ? member.full_name.charAt(0).toUpperCase()
            : (member.email?.charAt(0).toUpperCase() ?? '?')}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-bold text-foreground truncate">
            {member.full_name || member.email || 'Unknown'}
          </p>
          {member.role && (
            <span className={`inline-block text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border mt-0.5 ${
              member.role === 'admin'
                ? 'bg-violet/20 text-violet border-violet/30'
                : 'bg-card text-ink-3 border-border'
            }`}>
              {member.role}
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-center mb-3">
        <Stat value={member.leads_assigned} label="assigned" />
        <Stat value={`${conversionRate}%`} label="est. conversion" valueColor="text-lime" />
        <StatWithIcon icon={Phone} value={calledCount} label="called" iconColor="text-cyan" />
        <StatWithIcon icon={Calendar} value={bookedCount} label="booked" iconColor="text-cyan" valueColor="text-cyan" />
      </div>

      {hasLeads && Object.values(member.leads_by_status).some(v => v > 0) && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(member.leads_by_status).map(([status, count]) => {
            if (count === 0) return null;
            const s = status as LeadStatus;
            return (
              <div key={status} className="flex items-center gap-1 text-[10.5px]" title={`${STATUS_LABELS_DISPLAY[s]}: ${count}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${STATUS_COLORS[s]}`} />
                <span className="text-ink-3">{count}</span>
              </div>
            );
          })}
        </div>
      )}

      {/*
        LinkedIn contacts are counted apart from the status funnel above: `linkedin_leads`
        has no status column, so they have no place in `leads_by_status` or the conversion
        rate. Without this line a caller holding only LinkedIn contacts looked idle.
      */}
      {member.linkedin_assigned > 0 && (
        <div className="mt-3 pt-3 border-t border-border flex items-center gap-1.5 text-[11px] text-ink-2">
          <Users className="w-3 h-3" />
          linkedin contacts
          <span className="text-foreground font-bold">{member.linkedin_assigned}</span>
        </div>
      )}
    </div>
  );
}

interface StatProps {
  value: string | number;
  label: string;
  valueColor?: string;
}

function Stat({ value, label, valueColor }: StatProps) {
  return (
    <div>
      <p className={`text-[19px] font-bold ${valueColor || 'text-foreground'}`}>{value}</p>
      <p className="text-[10px] text-ink-3">{label}</p>
    </div>
  );
}

function StatWithIcon({ icon: Icon, value, label, iconColor, valueColor }: {
  icon: React.ComponentType<{ className?: string }>;
  value: string | number;
  label: string;
  iconColor?: string;
  valueColor?: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-center gap-1">
        <Icon className={`w-3.5 h-3.5 ${iconColor || 'text-ink-3'}`} />
        <p className={`text-[17px] font-bold ${valueColor || 'text-foreground'}`}>{value}</p>
      </div>
      <p className="text-[10px] text-ink-3">{label}</p>
    </div>
  );
}
