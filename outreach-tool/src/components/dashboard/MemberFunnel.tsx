import { type ConversionFunnel, FUNNEL_STEPS } from '@/components/dashboard/analytics-types';
import FunnelBar from '@/components/dashboard/FunnelBar';
import { CheckCircle, Calendar, Phone } from 'lucide-react';

interface MemberFunnelProps {
  funnel: ConversionFunnel;
}

export default function MemberFunnel({ funnel }: MemberFunnelProps) {
  if (!funnel || funnel.total === 0) return null;

  const calledCount = funnel.contacted + funnel.interested + funnel.send_info + funnel.meeting_booked;

  return (
    <div className="panel">
      <div className="panel-head">
        <h2 className="text-[12px] font-bold text-foreground">my conversion funnel</h2>
        <p className="text-[11px] text-ink-2">new to meeting booked</p>
      </div>

      <div className="px-4 py-4">
        {/* Top summary stats */}
        <div className="flex items-center justify-between mb-5">
          <StatItem value={funnel.total} label="total" />
          <ArrowSeparator />
          <StatItemWithIcon icon={Phone} value={calledCount} label="called" iconColor="text-violet" valueColor="text-violet" />
          <ArrowSeparator />
          <StatItemWithIcon icon={CheckCircle} value={funnel.interested + funnel.send_info + funnel.meeting_booked} label="interested" iconColor="text-lime" valueColor="text-lime" />
          <ArrowSeparator />
          <StatItemWithIcon icon={Calendar} value={funnel.meeting_booked} label="booked" iconColor="text-cyan" valueColor="text-cyan" />
        </div>

        {/* Funnel bars */}
        <div className="space-y-2.5">
          {FUNNEL_STEPS.filter(step => step.key !== 'total').map((step) => {
            const val = (funnel[step.key as keyof ConversionFunnel] || 0) as number;
            return (
              <FunnelBar
                key={step.key}
                label={step.label}
                value={val}
                total={funnel.total}
                colorKey={step.key}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StatItem({ value, label }: { value: number; label: string }) {
  return (
    <div className="text-center">
      <p className="text-[19px] font-bold text-foreground">{value}</p>
      <p className="text-[10px] text-ink-3">{label}</p>
    </div>
  );
}

function StatItemWithIcon({ icon: Icon, value, label, iconColor, valueColor }: {
  icon: React.ComponentType<{ className?: string }>;
  value: number;
  label: string;
  iconColor?: string;
  valueColor?: string;
}) {
  return (
    <div className="text-center">
      <Icon className={`w-4 h-4 ${iconColor || 'text-ink-3'} mx-auto`} />
      <p className={`text-[17px] font-bold ${valueColor || 'text-foreground'}`}>{value}</p>
      <p className="text-[10px] text-ink-3">{label}</p>
    </div>
  );
}

function ArrowSeparator() {
  return <span className="text-ink-3 text-[11px]">/</span>;
}
