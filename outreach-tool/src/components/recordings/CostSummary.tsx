'use client';

import { Phone, PhoneCall, DollarSign, Clock, Users } from 'lucide-react';
import { formatCost, formatDuration } from '@/components/calls/chart-buckets';

/** A Telnyx detail record, as stored. */
export interface ChargeRow {
  id: string;
  record_type: string;
  call_log_id: string | null;
  billed_sec: number | null;
  cost_usd: number | string | null;
  started_at: string | null;
}

/** A call as the cost panel needs it. */
export interface CostCallRow {
  id: string;
  caller_id: string | null;
  status: string | null;
  duration_seconds: number | null;
  billed_seconds: number | null;
  cost_usd: number | string | null;
}

interface CostSummaryProps {
  /** Every Telnyx charge in the window, matched to a call or not. */
  charges: ChargeRow[];
  /** The calls currently on screen, for talk time and the per-caller split. */
  calls: CostCallRow[];
  profiles: { id: string; full_name: string | null; email: string | null }[];
  /** The date window in words. */
  windowLabel: string;
}

const LINE_LABELS: Record<string, string> = {
  webrtc: 'WebRTC',
  'sip-trunking': 'SIP trunk',
  recording: 'Call recording',
};

const num = (value: number | string | null | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const isConnected = (call: CostCallRow) =>
  call.status === 'answered' || call.status === 'completed' || (call.duration_seconds || 0) > 0;

/**
 * What the calls cost, in the shape Telnyx bills them.
 *
 * The totals come from the detail records rather than from our own call rows, because a
 * charge exists whether or not this tool managed to attach it to a call. Anything that did
 * not attach is reported as its own line, so the parts always add up to the total instead
 * of quietly going missing.
 */
export default function CostSummary({ charges, calls, profiles, windowLabel }: CostSummaryProps) {
  const totalCost = charges.reduce((sum, c) => sum + num(c.cost_usd), 0);

  const byLine = new Map<string, { charges: number; billedSeconds: number; cost: number }>();
  charges.forEach((charge) => {
    const line = byLine.get(charge.record_type) || { charges: 0, billedSeconds: 0, cost: 0 };
    line.charges += 1;
    line.billedSeconds += charge.billed_sec || 0;
    line.cost += num(charge.cost_usd);
    byLine.set(charge.record_type, line);
  });

  // The carrier leg is the duration Telnyx reports as the call's own.
  const carrierBilled = byLine.get('sip-trunking')?.billedSeconds
    ?? Math.max(0, ...Array.from(byLine.values()).map((line) => line.billedSeconds));

  const talkSeconds = calls.reduce((sum, call) => sum + (call.duration_seconds || 0), 0);
  const connected = calls.filter(isConnected).length;
  const costPerConnected = connected > 0 ? totalCost / connected : 0;

  const linkedCost = calls.reduce((sum, call) => sum + num(call.cost_usd), 0);
  const unlinkedCost = Math.max(0, totalCost - linkedCost);
  const unlinkedCount = charges.filter((charge) => !charge.call_log_id).length;

  const perCaller = new Map<string, { calls: number; connected: number; talkSeconds: number; billedSeconds: number; cost: number }>();
  calls.forEach((call) => {
    const key = call.caller_id || 'unknown';
    const entry = perCaller.get(key) || { calls: 0, connected: 0, talkSeconds: 0, billedSeconds: 0, cost: 0 };
    entry.calls += 1;
    if (isConnected(call)) entry.connected += 1;
    entry.talkSeconds += call.duration_seconds || 0;
    entry.billedSeconds += call.billed_seconds || 0;
    entry.cost += num(call.cost_usd);
    perCaller.set(key, entry);
  });

  const perDay = new Map<string, number>();
  charges.forEach((charge) => {
    if (!charge.started_at) return;
    const d = new Date(charge.started_at);
    const pad = (n: number) => String(n).padStart(2, '0');
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    perDay.set(key, (perDay.get(key) || 0) + num(charge.cost_usd));
  });
  const days = Array.from(perDay.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const peakDay = days.reduce((max, [, cost]) => Math.max(max, cost), 0);

  const callerName = (id: string) => {
    const profile = profiles.find((p) => p.id === id);
    return profile?.full_name || profile?.email || 'Unassigned';
  };

  return (
    <div className="space-y-4 mb-6">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <Card icon={DollarSign} label="Total cost" value={formatCost(totalCost)} accent />
        <Card icon={Phone} label="Calls" value={String(calls.length)} />
        <Card icon={PhoneCall} label="Connected" value={String(connected)} />
        <Card icon={Clock} label="Talk time" value={formatDuration(talkSeconds)} />
        <Card icon={Clock} label="Billed time" value={formatDuration(carrierBilled)} />
        <Card icon={DollarSign} label="Per connected call" value={formatCost(costPerConnected)} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* The lines Telnyx bills, which is why one call shows up more than once. */}
        <section className="bg-secondary border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-1">Cost by line</h3>
          <p className="text-xs text-muted mb-4">One call is billed on several lines. This is the bill, {windowLabel}.</p>
          <div className="space-y-3">
            {byLine.size === 0 && <p className="text-xs text-muted">Nothing synced for these dates yet.</p>}
            {Array.from(byLine.entries())
              .sort((a, b) => b[1].cost - a[1].cost)
              .map(([type, line]) => (
                <div key={type}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-muted">{LINE_LABELS[type] || type}</span>
                    <span className="text-foreground font-medium">{formatCost(line.cost)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted mb-1">
                    <span>{formatDuration(line.billedSeconds)} billed</span>
                    <span>{line.charges} charge{line.charges === 1 ? '' : 's'}</span>
                  </div>
                  <div className="w-full bg-card rounded-full h-2">
                    <div
                      className="h-2 rounded-full bg-primary/70"
                      style={{ width: `${totalCost > 0 ? (line.cost / totalCost) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              ))}
          </div>
          {unlinkedCost > 0 && (
            <p className="text-[11px] text-muted mt-4 border-t border-border pt-3">
              {formatCost(unlinkedCost)} of this ({unlinkedCount} charge{unlinkedCount === 1 ? '' : 's'}) is not linked to a
              call in this tool, so it shows in the total but not against a lead or a caller.
            </p>
          )}
        </section>

        {/* Cost per day, so a spike is visible without opening the invoice. */}
        <section className="bg-secondary border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-1">Cost per day</h3>
          <p className="text-xs text-muted mb-4">Every line of every call, added up.</p>
          {days.length === 0 ? (
            <p className="text-xs text-muted">Nothing synced for these dates yet.</p>
          ) : (
            <div className="space-y-2">
              {days.map(([day, cost]) => (
                <div key={day} className="flex items-center gap-3">
                  <span className="text-xs text-muted w-16 shrink-0">
                    {new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                  </span>
                  <div className="flex-1 bg-card rounded-full h-2">
                    <div className="h-2 rounded-full bg-primary/70" style={{ width: `${peakDay > 0 ? (cost / peakDay) * 100 : 0}%` }} />
                  </div>
                  <span className="text-xs text-foreground w-14 text-right shrink-0">{formatCost(cost)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Who is spending it. */}
        <section className="bg-secondary border border-border rounded-xl p-5">
          <h3 className="text-sm font-semibold text-foreground mb-1 flex items-center gap-2">
            <Users className="w-4 h-4 text-muted" />
            Cost by caller
          </h3>
          <p className="text-xs text-muted mb-4">Only calls this tool knows the caller for.</p>
          {perCaller.size === 0 ? (
            <p className="text-xs text-muted">No calls match the current filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left text-[11px] font-medium text-muted uppercase tracking-wide py-1.5">Caller</th>
                    <th className="text-right text-[11px] font-medium text-muted uppercase tracking-wide py-1.5">Calls</th>
                    <th className="text-right text-[11px] font-medium text-muted uppercase tracking-wide py-1.5">Talk</th>
                    <th className="text-right text-[11px] font-medium text-muted uppercase tracking-wide py-1.5">Billed</th>
                    <th className="text-right text-[11px] font-medium text-muted uppercase tracking-wide py-1.5">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {Array.from(perCaller.entries())
                    .sort((a, b) => b[1].cost - a[1].cost)
                    .map(([callerId, entry]) => (
                      <tr key={callerId}>
                        <td className="py-1.5 text-muted truncate max-w-[140px]">
                          {callerId === 'unknown' ? 'Unknown' : callerName(callerId)}
                        </td>
                        <td className="py-1.5 text-right text-foreground">{entry.calls}</td>
                        <td className="py-1.5 text-right text-muted">{formatDuration(entry.talkSeconds)}</td>
                        <td className="py-1.5 text-right text-muted">{formatDuration(entry.billedSeconds)}</td>
                        <td className="py-1.5 text-right text-foreground">{formatCost(entry.cost)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Card({
  icon: Icon,
  label,
  value,
  accent,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-secondary border border-border rounded-xl px-4 py-3">
      <div className="flex items-center gap-1.5 text-[11px] text-muted uppercase tracking-wide">
        <Icon className="w-3.5 h-3.5" />
        {label}
      </div>
      <p className={`text-xl font-bold mt-1 ${accent ? 'text-accent' : 'text-foreground'}`}>{value}</p>
    </div>
  );
}
