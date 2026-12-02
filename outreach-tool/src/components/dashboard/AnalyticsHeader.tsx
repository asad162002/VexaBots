import { type MemberStats, type LeadStatus, FUNNEL_STEPS, STATUS_COLORS, STATUS_LABELS_DISPLAY } from '@/components/dashboard/analytics-types';
import { Phone, Calendar } from 'lucide-react';

interface AnalyticsHeaderProps {
  isAdmin: boolean;
  dateFilter: string;
  setDateFilter: (v: string) => void;
  leadsCount: number;
}

export default function AnalyticsHeader({ isAdmin, dateFilter, setDateFilter, leadsCount }: AnalyticsHeaderProps) {
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="eyebrow">outreach / insight</div>
          <h1 className="text-[24px] font-bold text-foreground mt-1">analytics</h1>
          <p className="text-[11.5px] text-ink-2 mt-1">
            {isAdmin ? 'team performance and lead distribution' : 'your personal lead performance'}
          </p>
        </div>
        {!isAdmin && (
          <span className="text-[10px] tracking-[0.14em] uppercase text-amber bg-amber/10 border border-amber/30 rounded-[3px] px-2 py-1 shrink-0">
            member view
          </span>
        )}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <select
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="field w-[170px]"
        >
          <option value="all">All Time</option>
          <option value="30d">Last 30 Days</option>
          <option value="7d">Last 7 Days</option>
          <option value="24h">Last 24 Hours</option>
        </select>
        <p className="text-[11px] text-ink-3">
          showing <span className="text-foreground">{leadsCount}</span> lead{leadsCount !== 1 ? 's' : ''}
        </p>
      </div>
    </div>
  );
}
