'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { Phone, RefreshCw, AlertCircle } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { CallControls, CallLeadRow, getStatusColor, getStatusLabel } from '@/components/calls/calls-types';
import type { WorklistLead, CallLog } from '@/components/calls/calls-types';
import CallPanel from '@/components/queue/CallPanel';
import { useCall } from '@/components/queue/CallProvider';
import { type Lead } from '@/lib/types';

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
 * The date window, as one predicate, so the worklist's call column and the history below
 * are filtered by exactly the same rule. The day is the browser's local day, which is how
 * the timestamps in the Date column are read.
 */
const withinWindow = (log: CallLog, dateFrom: string, dateTo: string) => {
  if (dateFrom && new Date(log.created_at) < new Date(`${dateFrom}T00:00:00`)) return false;
  if (dateTo && new Date(log.created_at) > new Date(`${dateTo}T23:59:59`)) return false;
  return true;
};

/** A worklist row as the shape the call panel and its booking modal expect. */
const toLead = (row: WorklistLead): Lead => ({
  id: row.id,
  owner_id: null,
  title: row.title,
  category_name: null,
  categories: null,
  phone: row.phone,
  address: null,
  city: null,
  postal_code: null,
  country_code: null,
  website: null,
  total_score: null,
  reviews_count: null,
  place_id: null,
  rank: null,
  is_advertisement: null,
  search_string: null,
  url: null,
  opening_hours: null,
  is_24_hours: null,
  permanently_closed: null,
  temporarily_closed: null,
  domain: null,
  owner_name: row.owner_name,
  owner_role: null,
  owner_linkedin_url: null,
  owner_snippet: null,
  owner_found: null,
  apollo_phone: null,
  apollo_linkedin: null,
  apollo_employees: null,
  apollo_revenue: null,
  apollo_founded: null,
  apollo_description: null,
  apollo_tech_stack: null,
  apollo_keywords: null,
  running_google_ads: null,
  running_fb_ads: null,
  revenue_proxy: null,
  ad_running: null,
  no_chatbot: null,
  no_crm: null,
  no_booking_system: null,
  multi_channel_inbound: null,
  company_size_estimate: null,
  icp_score: row.icp_score,
  icp_breakdown: null,
  status: (row.status as Lead['status']) || 'new',
  source: row.lead_table === 'linkedin_leads' ? 'linkedin' : ((row.source as Lead['source']) || 'manual'),
  notes: null,
  meeting_link: null,
  source_details: null,
  last_contacted_at: null,
  next_follow_up_at: null,
  assigned_to: row.assigned_to,
  assigned_at: null,
  assigned_by: null,
  created_at: '',
  updated_at: '',
  lead_table: row.lead_table,
});

function CallsPage() {
  const { user, isAdmin, loading: authLoading, callerNumber } = useAuth();
  const { status: callStatus, callInProgress, startCall, resetCall } = useCall();

  const [profiles, setProfiles] = useState<Array<{ id: string; full_name: string | null; email: string | null; caller_id_number: string | null }>>([]);
  /** Rows this user is allowed to dial: active, with a phone, from both lead tables. */
  const [worklist, setWorklist] = useState<WorklistLead[]>([]);
  const [callLogs, setCallLogs] = useState<CallLog[]>([]);
  const [leadNames, setLeadNames] = useState<Record<string, string>>({});
  /** The lead currently loaded into the call panel. */
  const [activeLead, setActiveLead] = useState<Lead | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'called' | 'not_called'>('all');
  const [searchQuery, setSearchQuery] = useState('');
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
        .select('id, full_name, email, phone_number, caller_id_number, role')
        .not('caller_id_number', 'is', null);
      if (profilesError) {
        console.error('Error fetching profiles:', profilesError);
      } else {
        setProfiles(profilesData ?? []);
        /*
         * No caller is preselected. The worklist and the history below then describe every
         * lead and call the signed-in user is allowed to see: a member's own, an admin's
         * all. Preselecting the first profile used to hide every other caller behind a
         * filter nobody had chosen.
         */
        setSelectedProfile('');
      }

      const [leadsRes, contactsRes, logsRes] = await Promise.all([
        supabase
          .from('leads')
          .select('id, title, owner_name, phone, status, source, icp_score, assigned_to, deleted_at'),
        supabase
          .from('linkedin_leads')
          .select('id, lead_name, title, phone, source, assigned_to, deleted_at'),
        supabase
          .from('call_logs')
          .select('*')
          .order('created_at', { ascending: false }),
      ]);

      if (leadsRes.error) console.error('Error fetching leads:', leadsRes.error);
      if (contactsRes.error) console.error('Error fetching contacts:', contactsRes.error);
      if (logsRes.error) console.error('Error fetching call logs:', logsRes.error);

      type LeadRow = { id: string; title: string | null; owner_name: string | null; phone: string | null; status: string | null; source: string | null; icp_score: number | null; assigned_to: string | null; deleted_at: string | null };
      type ContactRow = { id: string; lead_name: string | null; title: string | null; phone: string | null; source: string | null; assigned_to: string | null; deleted_at: string | null };

      const leadRows = (leadsRes.data ?? []) as LeadRow[];
      const contactRows = (contactsRes.data ?? []) as ContactRow[];

      // Names for the history, archived rows included: a call logged against a lead that has
      // since been archived still has to say which lead it was.
      const nameMap: Record<string, string> = {};
      leadRows.forEach((l) => { nameMap[l.id] = l.title || 'Untitled Lead'; });
      contactRows.forEach((c) => { nameMap[c.id] = c.lead_name || 'Untitled Contact'; });
      setLeadNames(nameMap);

      const logs = (logsRes.data ?? []) as CallLog[];
      // Members only see their own call logs.
      setCallLogs(isAdmin ? logs : logs.filter((l) => l.caller_id === user?.id));

      /*
       * The worklist is what can be dialed: an active row with a phone number, from either
       * lead table. Archived rows and rows with no number are not work, and listing them is
       * what made this table read as a dump of extra leads it could not call.
       */
      const hasPhone = (row: { phone: string | null; deleted_at: string | null }) =>
        !row.deleted_at && !!row.phone && row.phone.trim() !== '';

      const dialable: WorklistLead[] = [
        ...leadRows.filter(hasPhone).map((l): WorklistLead => ({
          id: l.id,
          lead_table: 'leads',
          title: l.title,
          owner_name: l.owner_name,
          phone: l.phone,
          status: l.status,
          source: l.source,
          icp_score: l.icp_score,
          assigned_to: l.assigned_to,
          call_logs: [],
          last_in_window: null,
        })),
        ...contactRows.filter(hasPhone).map((c): WorklistLead => ({
          id: c.id,
          lead_table: 'linkedin_leads',
          title: c.lead_name || c.title,
          owner_name: c.title,
          phone: c.phone,
          status: null,
          source: c.source,
          icp_score: null,
          assigned_to: c.assigned_to,
          call_logs: [],
          last_in_window: null,
        })),
      ];

      const scoped = isAdmin ? dialable : dialable.filter((row) => row.assigned_to === user?.id);

      // Attach every call logged against each row. The log query is newest first, so
      // index 0 is that row's most recent call.
      setWorklist(scoped.map((row) => ({
        ...row,
        call_logs: logs.filter((l) => l.lead_id === row.id || l.linkedin_lead_id === row.id),
      })));
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setLoading(false);
    }
  };

  /** The caller the page is looking at, or everyone. */
  const callerWorklist = useMemo(
    () => (selectedProfile ? worklist.filter((row) => row.assigned_to === selectedProfile) : worklist),
    [worklist, selectedProfile]
  );

  const windowedWorklist = useMemo(
    () => callerWorklist.map((row) => ({
      ...row,
      last_in_window: row.call_logs.find((log) => withinWindow(log, dateFrom, dateTo)) ?? null,
    })),
    [callerWorklist, dateFrom, dateTo]
  );

  const calledCount = windowedWorklist.filter((row) => row.last_in_window).length;

  const filteredWorklist = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return windowedWorklist.filter((row) => {
      if (filterStatus === 'called' && !row.last_in_window) return false;
      if (filterStatus === 'not_called' && row.last_in_window) return false;
      if (!q) return true;
      return (
        (row.title?.toLowerCase() || '').includes(q) ||
        (row.owner_name?.toLowerCase() || '').includes(q) ||
        (row.phone?.toLowerCase() || '').includes(q)
      );
    });
  }, [windowedWorklist, filterStatus, searchQuery]);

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

  /** The window in words, for the worklist's call column. */
  const windowPhrase =
    dateFrom && dateTo
      ? dateFrom === dateTo
        ? `on ${formatDay(dateFrom)}`
        : `between ${formatDay(dateFrom)} and ${formatDay(dateTo)}`
      : dateFrom
        ? `since ${formatDay(dateFrom)}`
        : dateTo
          ? `up to ${formatDay(dateTo)}`
          : '';

  const rangeLabel = windowPhrase ? `Calls ${windowPhrase}` : 'All calls';

  const filteredLogs = callLogs.filter((log) => {
    /*
     * Inbound calls carry no caller, so they are not attributed to any rep: they belong to
     * every view of the day rather than vanishing the moment a caller is selected.
     */
    if (selectedProfile && log.caller_id && log.caller_id !== selectedProfile) return false;
    return withinWindow(log, dateFrom, dateTo);
  });

  const totalDuration = filteredLogs.reduce((sum, l) => sum + (l.duration_seconds || 0), 0);
  const answeredCount = filteredLogs.filter((l) => l.status === 'answered' || l.status === 'completed').length;

  /**
   * Dial through the shared call provider, the same path My Queue uses: it mints the
   * WebRTC call and writes the call_logs row server side.
   *
   * The phone icon on this page used to POST to /api/telnyx/call-log, which only inserts a
   * log row and reports "Call initiated" without ever placing a call. This page had no
   * line and no controls, so a caller could not have hung up either.
   */
  const handleDial = (row: WorklistLead) => {
    if (!row.phone || callInProgress) return;
    setActiveLead(toLead(row));
    startCall(row.phone, row.id, row.lead_table);
  };

  const handleCallerChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedProfile(e.target.value);
    if (callInProgress) resetCall();
  };

  // Don't render until auth is loaded to avoid flash of member UI for admins
  if (loading || authLoading) {
    return null;
  }

  return (
    <div className="p-6 min-h-screen bg-background">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Cold Caller Dashboard</h1>
          <p className="text-xs text-muted mt-0.5">
            {windowPhrase
              ? `Worklist showing calls ${windowPhrase}, and go out on your own line`
              : 'Worklist of every lead you can call, and go out on your own line'}
          </p>
        </div>
        <button onClick={fetchData} className="text-xs text-muted hover:text-foreground transition" title="Refresh">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <CallControls
        isAdmin={isAdmin}
        selectedProfile={selectedProfile}
        profiles={profiles}
        filterStatus={filterStatus}
        onCallerChange={handleCallerChange}
        onFilterChange={setFilterStatus}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        leadsCount={windowedWorklist.length}
        calledCount={calledCount}
        pendingCount={windowedWorklist.length - calledCount}
      />

      {!callerNumber && (
        <div className="mb-4 flex items-center gap-2 p-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg text-sm text-yellow-300">
          <AlertCircle className="w-4 h-4" />
          No phone number assigned to your account, so dialing is off. Add one in Settings first.
        </div>
      )}

      {/*
        Worklist and dialer side by side. The list is who to call; the panel is the line,
        with mute, hold, keypad and hang up, and it stays put while the list is filtered.
      */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        <div className="bg-secondary border border-border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Lead</th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Phone</th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">
                    {windowPhrase ? `Last Call ${windowPhrase}` : 'Last Call'}
                  </th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Duration</th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredWorklist.map((row) => (
                  <CallLeadRow
                    key={`${row.lead_table}:${row.id}`}
                    lead={row}
                    dialing={callInProgress}
                    onDial={handleDial}
                    windowLabel={windowPhrase || 'recorded'}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {filteredWorklist.length === 0 && (
            <div className="text-center py-12">
              <Phone className="w-12 h-12 text-muted mx-auto mb-3" />
              <p className="text-muted">No leads to call with these filters.</p>
            </div>
          )}
        </div>

        <div className="xl:sticky xl:top-6">
          {activeLead ? (
            <CallPanel lead={activeLead} onCallEnd={fetchData} />
          ) : (
            <div className="bg-secondary border border-border rounded-xl p-5">
              <h2 className="text-sm font-semibold text-foreground mb-1">Dialer</h2>
              <p className="text-xs text-muted">
                Press the phone icon on a lead to open the line here. The call is placed from
                your own number, and its log is written automatically.
              </p>
            </div>
          )}
          {callStatus === 'ended' && activeLead && (
            <button
              onClick={() => { resetCall(); setActiveLead(null); fetchData(); }}
              className="w-full mt-3 text-xs text-muted hover:text-foreground transition"
            >
              Clear finished call
            </button>
          )}
        </div>
      </div>

      {/* Call History */}
      <div className="mt-8">
        {/*
          Picking a single day is the usual job here, so it gets a control of its own: it
          sets both ends of the range, which is what "the calls that happened on this date"
          means. From and To stay for a span, and both drive the same state, so the table,
          the worklist above and the counts can never disagree with the controls.
        */}
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Call History</h2>
            <p className="text-xs text-muted mt-0.5">{rangeLabel}</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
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
          <span>{answeredCount} answered</span>
          <span>{Math.floor(totalDuration / 60)}m {totalDuration % 60}s total</span>
        </div>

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
                No calls found{windowPhrase ? ` ${windowPhrase}` : ''}
                {selectedProfile ? ' for this caller' : ''}.
              </p>
              {windowPhrase && (
                <button
                  onClick={() => { setDateFrom(''); setDateTo(''); }}
                  className="mt-3 text-xs text-muted hover:text-foreground transition"
                >
                  Show all calls
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CallsPage;
