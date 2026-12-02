import { type ConversionFunnel, FUNNEL_STEPS } from '@/components/dashboard/analytics-types';
import { CheckCircle } from 'lucide-react';

const STEP_COLORS: Record<string, string> = {
  new: 'var(--ink-2)',
  contacted: 'var(--cyan)',
  interested: 'var(--lime)',
  send_info: 'var(--amber)',
  meeting_booked: 'var(--violet)',
  not_interested: 'var(--red)',
  dead: 'var(--ink-3)',
};

interface FunnelBarProps {
  label: string;
  value: number;
  total: number;
  colorKey: string;
}

export default function FunnelBar({ label, value, total, colorKey }: FunnelBarProps) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  const barColor = STEP_COLORS[colorKey] || 'var(--ink-2)';

  return (
    <div className="flex items-center gap-3">
      <div className="flex items-center gap-2 w-28 shrink-0">
        <span className="text-[11px]" style={{ color: barColor }}>{label}</span>
      </div>
      <div className="flex-1">
        <div className="w-full bg-card border border-border rounded-[2px] h-2">
          <div
            className="h-full rounded-[2px] transition-all"
            style={{ width: `${pct}%`, backgroundColor: barColor }}
          />
        </div>
      </div>
      <div className="w-16 text-right shrink-0">
        <span className="text-[11.5px] text-foreground">{value}</span>
        <span className="text-[10px] text-ink-3 ml-1.5">{pct}%</span>
      </div>
    </div>
  );
}
