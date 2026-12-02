import { type MemberStats, type ConversionFunnel, FUNNEL_STEPS } from '@/components/dashboard/analytics-types';

interface TeamConversionFunnelProps {
  memberStats: MemberStats[];
}

export default function TeamConversionFunnel({ memberStats }: TeamConversionFunnelProps) {
  return (
    <div className="panel">
      <div className="panel-head">
        <h2 className="text-[12px] font-bold text-foreground">team conversion funnel</h2>
        <p className="text-[11px] text-ink-2">new to meeting booked, per member</p>
      </div>

      <div className="px-4 py-4 space-y-4">
        {memberStats.map((member) => {
          const total = member.funnel.total;
          if (total === 0) return null;

          const steps = FUNNEL_STEPS.filter(step => step.key !== 'total');

          return (
            <div key={member.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] text-ink-2 truncate">
                  {member.full_name || member.email}
                </span>
                <span className="text-[11px] text-ink-2 shrink-0">
                  <span className="text-cyan font-bold">{member.funnel.meeting_booked}</span>/{total} booked ({Math.round((member.funnel.meeting_booked / total) * 100)}%)
                </span>
              </div>
              <div className="flex items-center gap-1">
                {steps.map((step) => {
                  const val = getFunnelValue(step.key, member.funnel);
                  const pct = total > 0 ? Math.round((val / total) * 100) : 0;
                  return (
                    <div key={step.key} className="flex-1 flex flex-col items-center">
                      <p className={`text-[11px] ${step.color}`}>{val}</p>
                      <p className="text-[10px] text-ink-3">{pct}%</p>
                    </div>
                  );
                })}
              </div>
              <div className="w-full bg-card border border-border rounded-[2px] h-2">
                <div
                  className="h-full rounded-[2px] bg-cyan"
                  style={{
                    width: `${total > 0 ? (member.funnel.meeting_booked / total) * 100 : 0}%`
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function getFunnelValue(key: string, funnel: ConversionFunnel): number {
  switch (key) {
    case 'meeting_booked': return funnel.meeting_booked;
    case 'interested': return funnel.interested;
    case 'send_info': return funnel.send_info;
    case 'contacted': return funnel.contacted;
    case 'not_interested': return funnel.not_interested;
    case 'dead': return funnel.dead;
    case 'new': return funnel.new;
    default: return 0;
  }
}
