'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Phone, RefreshCw } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { getStatusColor, getStatusLabel } from '@/components/calls/calls-types';
import type { CallLog } from '@/components/calls/calls-types';
import CallMetricsChart from '@/components/calls/CallMetricsChart';

type DayPreset = 'today' | 'yesterday' | 'week' | 'all';

const DAY_PRESETS: { key: DayPreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'all', label: 'All time' },
];

/**
 * yyyy-mm-dd for a Date, in the browser's own day.
 *
 * toISOString would give the UTC day, which is a day out for anyone east of Greenwich:
 * a call made at 2am in Islamabad belongs to that local day, not to the one before it.
 */
const dayValue = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const daysAgo = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
};

/** A stored date as words, e.g. 24 Nov 2026. */
const formatDay = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/**
 * The call log, by caller and by date.
 *
 * This page used to carry a worklist of leads above the log, with a call button. It was
 * removed: Nothing on it was needed to read the log, its button never placed a call, and
 * My Queue is where calling happens. What is left is the log and the filters that read it.
 */
function CallsPage() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const [profiles, setProfiles] = useState<Array<{ id: string; full_name: string | null; email: string | null; caller_id_number: string | null }>>([]);
  const [callLogs, setCallLogs] = useState<CallLog[]>([]);
  const [leadNames, setLeadNames] = useState<Record<string, string>>({});
  const [selectedProfile, setSelectedProfile] = useState<string>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('id, full_name, email, caller_id_number')
        .not('caller_id_number', 'is', null);
      if (profilesError) console.error('Error fetching profiles:', profilesError);
      else setProfiles(profilesData ?? []);

      const [leadsRes, contactsRes, logsRes] = await Promise.all([
        supabase.from('leads').select('id, title, deleted_at'),
        supabase.from('linkedin_leads').select('id, lead_name, deleted_at'),
        supabase.from('call_logs').select('*').order('created_at', { ascending: false }),
      ]);

      if (leadsRes.error) console.error('Error fetching leads:', leadsRes.error);
      if (contactsRes.error) console.error('Error fetching contacts:', contactsRes.error);
      if (logsRes.error) console.error('Error fetching call logs:', logsRes.error);

      // Archived rows are named too: a call logged against a lead that has since been
      // archived still has to say which lead it was.
      const nameMap: Record<string, string> = {};
      (leadsRes.data ?? []).forEach((l: { id: string; title: string | null }) => {
        nameMap[l.id] = l.title || 'Untitled Lead';
      });
      (contactsRes.data ?? []).forEach((c: { id: string; lead_name: string | null }) => {
        nameMap[c.id] = c.lead_name || 'Untitled Contact';
      });
      setLeadNames(nameMap);

      const logs = (logsRes.data ?? []) as CallLog[];
      // Members only see their own call logs.
      setCallLogs(isAdmin ? logs : logs.filter((l) => l.caller_id === user?.id));
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  const today = dayValue(new Date());
  const yesterday = dayValue(daysAgo(1));
  const weekStart = dayValue(daysAgo(6));

  /** A single day: both ends of the range move together. */
  const pickDay = (date: string) => {
    setDateFrom(date);
    setDateTo(date);
  };

  const applyPreset = (preset: DayPreset) => {
    if (preset === 'today') pickDay(today);
    else if (preset === 'yesterday') pickDay(yesterday);
    else if (preset === 'week') {
      setDateFrom(weekStart);
      setDateTo(today);
    } else {
      setDateFrom('');
      setDateTo('');
    }
  };

  const activePreset: DayPreset | null =
    !dateFrom && !dateTo ? 'all'
      : dateFrom === today && dateTo === today ? 'today'
        : dateFrom === yesterday && dateTo === yesterday ? 'yesterday'
          : dateFrom === weekStart && dateTo === today ? 'week'
            : null;

  /**
   * The dates in words, so the table says which day it is showing even when the inputs are
   * scrolled out of view. The From / To inputs hold the range; this is the same state
   * spelled out.
   */
  const rangePhrase =
    dateFrom && dateTo
      ? dateFrom === dateTo
        ? `on ${formatDay(dateFrom)}`
        : `between ${formatDay(dateFrom)} and ${formatDay(dateTo)}`
      : dateFrom
        ? `from ${formatDay(dateFrom)} onwards`
        : dateTo
          ? `up to ${formatDay(dateTo)}`
          : '';

  const rangeLabel = rangePhrase ? `Calls ${rangePhrase}` : 'All calls';

  const filteredLogs = callLogs.filter((log) => {
    /*
     * Inbound calls carry no caller, so they are not attributed to any rep: they belong to
     * every view of the day rather than vanishing the moment a caller is selected.
     */
    if (selectedProfile && log.caller_id && log.caller_id !== selectedProfile) return false;
    if (dateFrom && new Date(log.created_at) < new Date(`${dateFrom}T00:00:00`)) return false;
    if (dateTo && new Date(log.created_at) > new Date(`${dateTo}T23:59:59`)) return false;
    return true;
  });

  // Don't render until auth is loaded to avoid flash of member UI for admins
  if (loading || authLoading) {
    return null;
  }

  return (
    <div className="p-6 min-h-screen bg-background">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Call Dialer</h1>
          <p className="text-xs text-muted mt-0.5">
            Every call your callers logged, filtered by caller and by date.
          </p>
        </div>
        <button onClick={fetchData} className="text-xs text-muted hover:text-foreground transition" title="Refresh">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/*
        One filter bar for the whole page. Picking a single day sets both ends of the range,
        which is what "the calls that happened on this date" means; From and To stay for a
        span. Both drive the same state as the caller selector, so the table and the counts
        below can never disagree with the controls.
      */}
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{rangeLabel}</h2>
          <p className="text-xs text-muted mt-0.5">
            {selectedProfile
              ? `Only ${profiles.find(p => p.id === selectedProfile)?.full_name || profiles.find(p => p.id === selectedProfile)?.email || 'this caller'}'s calls, plus inbound calls, which have no caller.`
              : 'Every caller, including inbound calls, which have no caller.'}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {isAdmin && (
            <div className="flex items-center gap-1.5">
              <label htmlFor="call-history-caller" className="text-xs text-muted">Caller</label>
              <select
                id="call-history-caller"
                value={selectedProfile}
                onChange={(e) => setSelectedProfile(e.target.value)}
                className="bg-card border border-border rounded-lg px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary [&>option]:bg-secondary [&>option]:text-foreground"
              >
                <option value="">All callers</option>
                {profiles.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <label htmlFor="call-history-date" className="text-xs text-muted">Date</label>
            <input
              id="call-history-date"
              type="date"
              value={dateFrom === dateTo ? dateFrom : ''}
              onChange={(e) => pickDay(e.target.value)}
              className="bg-card border border-border rounded-lg px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="flex items-center gap-1">
            {DAY_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => applyPreset(preset.key)}
                className={`text-xs px-2 py-1 rounded-lg border transition ${
                  activePreset === preset.key
                    ? 'bg-primary/20 text-accent border-primary/40'
                    : 'text-muted border-border hover:text-foreground hover:bg-card'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-muted">From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-card border border-border rounded-lg px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-muted">To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-card border border-border rounded-lg px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {(dateFrom || dateTo) && (
            <button
              onClick={() => { setDateFrom(''); setDateTo(''); }}
              className="text-xs text-muted hover:text-foreground"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4 mb-3 text-xs text-muted">
        <span>{filteredLogs.length} call{filteredLogs.length !== 1 ? 's' : ''}</span>
      </div>

      {/* Talk time, billed time and cost for exactly what is filtered above, built from the
          same rows the log below renders, so the two can never disagree. */}
      <CallMetricsChart
        logs={filteredLogs}
        rangePhrase={rangePhrase}
        singleDay={!!dateFrom && dateFrom === dateTo}
      />

      <div className="bg-secondary border border-border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Date</th>
                <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Lead</th>
                <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Caller</th>
                <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">To Number</th>
                <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Status</th>
                <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredLogs.map((log) => {
                const leadKey = log.lead_id ?? log.linkedin_lead_id ?? '';
                const lead = leadKey ? leadNames[leadKey] : null;
                const caller = profiles.find(p => p.id === log.caller_id);
                const mins = Math.floor((log.duration_seconds || 0) / 60);
                const secs = (log.duration_seconds || 0) % 60;
                // An inbound call has no rep who placed it and may match no lead, so
                // it is identified by the number that called in.
                const isInbound = log.direction === 'inbound';
                const missed = isInbound && log.status === 'no_answer';
                return (
                  <tr key={log.id} className="hover:bg-card/50">
                    <td className="px-4 py-2.5 text-sm text-muted">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-foreground">
                      {lead || (isInbound ? log.from_number : 'Unknown Lead')}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-muted">
                      {isInbound ? 'Inbound' : (caller?.full_name || caller?.email || 'Unknown')}
                    </td>
                    <td className="px-4 py-2.5 text-sm text-muted">
                      {isInbound ? log.from_number : log.to_number}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full border ${getStatusColor(log.status)}`}>
                        {missed ? 'Missed inbound' : getStatusLabel(log.status)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-sm text-muted">
                      {log.duration_seconds ? `${mins}m ${secs}s` : '-'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filteredLogs.length === 0 && (
          <div className="text-center py-12">
            <Phone className="w-12 h-12 text-muted mx-auto mb-3" />
            <p className="text-muted">
              No calls found{rangePhrase ? ` ${rangePhrase}` : ''}
              {selectedProfile ? ' for this caller' : ''}.
            </p>
            {(rangePhrase || selectedProfile) && (
              <button
                onClick={() => { setDateFrom(''); setDateTo(''); setSelectedProfile(''); }}
                className="mt-3 text-xs text-muted hover:text-foreground transition"
              >
                Show all calls
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default CallsPage;
