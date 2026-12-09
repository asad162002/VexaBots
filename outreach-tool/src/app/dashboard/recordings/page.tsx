'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { Phone, Play, RefreshCw, Search, Download, AlertCircle, Mic } from 'lucide-react';
import Spinner from '@/components/ui/spinner';
import Pagination from '@/components/ui/pagination';
import CostSummary, { type ChargeRow, type CostCallRow } from '@/components/recordings/CostSummary';
import { formatCost, formatDuration } from '@/components/calls/chart-buckets';
import { getStatusColor, getStatusLabel } from '@/components/calls/calls-types';

type DayPreset = 'today' | 'yesterday' | 'week' | 'all';
type Direction = 'all' | 'outbound' | 'inbound';

const DAY_PRESETS: { key: DayPreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'all', label: 'All time' },
];

const PAGE_SIZE = 50;
/** How stale the synced figures may be before the page refreshes them itself. */
const AUTO_SYNC_AFTER_MS = 15 * 60 * 1000;
/** Charges are read for the longest window the sync supports and filtered in the browser. */
const CHARGE_WINDOW_DAYS = 90;

interface CallRow {
  id: string;
  lead_id: string | null;
  linkedin_lead_id: string | null;
  caller_id: string | null;
  direction: string | null;
  from_number: string | null;
  to_number: string | null;
  status: string | null;
  duration_seconds: number | null;
  billed_seconds: number | null;
  cost_usd: number | string | null;
  cost_currency: string | null;
  telnyx_recording_id: string | null;
  recording_duration_secs: number | null;
  created_at: string;
}

interface PlayerState {
  loading?: boolean;
  url?: string;
  error?: string;
}

const dayValue = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const daysAgo = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
};

const formatDay = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const digits = (value: string | null | undefined) => (value || '').replace(/\D/g, '');

/**
 * Is this moment inside the chosen dates? The day is the browser's local day, which is how
 * the Date column reads the same timestamps.
 */
const withinWindow = (iso: string | null, dateFrom: string, dateTo: string) => {
  if (!iso) return false;
  if (dateFrom && new Date(iso) < new Date(`${dateFrom}T00:00:00`)) return false;
  if (dateTo && new Date(iso) > new Date(`${dateTo}T23:59:59`)) return false;
  return true;
};

/**
 * The recordings Telnyx holds, and what those calls cost.
 *
 * Admin only, because it is the account's bill and other people's calls. The audio itself
 * is never stored here: a fresh ten-minute link is minted per play, so the API key stays on
 * the server and an old link in a stale tab cannot be used later.
 */
export default function RecordingsPage() {
  const { isAdmin, loading: authLoading } = useAuth();

  const [calls, setCalls] = useState<CallRow[]>([]);
  const [charges, setCharges] = useState<ChargeRow[]>([]);
  const [profiles, setProfiles] = useState<{ id: string; full_name: string | null; email: string | null }[]>([]);
  const [leadNames, setLeadNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [telnyxReady, setTelnyxReady] = useState(true);

  const [selectedProfile, setSelectedProfile] = useState('');
  const [direction, setDirection] = useState<Direction>('all');
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [recordedOnly, setRecordedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const [players, setPlayers] = useState<Record<string, PlayerState>>({});

  const autoSyncRan = useRef(false);

  const loadData = useCallback(async () => {
    try {
      const sinceIso = new Date(Date.now() - CHARGE_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();

      const [callsRes, chargesRes, profilesRes, leadsRes, contactsRes] = await Promise.all([
        supabase
          .from('call_logs')
          .select('id, lead_id, linkedin_lead_id, caller_id, direction, from_number, to_number, status, duration_seconds, billed_seconds, cost_usd, cost_currency, telnyx_recording_id, recording_duration_secs, created_at')
          .gte('created_at', sinceIso)
          .order('created_at', { ascending: false }),
        supabase
          .from('call_charges')
          .select('id, record_type, call_log_id, billed_sec, cost_usd, started_at')
          .gte('started_at', sinceIso),
        supabase.from('profiles').select('id, full_name, email'),
        supabase.from('leads').select('id, title'),
        supabase.from('linkedin_leads').select('id, lead_name'),
      ]);

      if (callsRes.error) console.error('Error fetching calls:', callsRes.error);
      if (chargesRes.error) console.error('Error fetching charges:', chargesRes.error);

      setCalls((callsRes.data ?? []) as CallRow[]);
      setCharges((chargesRes.data ?? []) as ChargeRow[]);
      setProfiles(profilesRes.data ?? []);

      const names: Record<string, string> = {};
      (leadsRes.data ?? []).forEach((l: { id: string; title: string | null }) => { names[l.id] = l.title || 'Untitled Lead'; });
      (contactsRes.data ?? []).forEach((c: { id: string; lead_name: string | null }) => { names[c.id] = c.lead_name || 'Untitled Contact'; });
      setLeadNames(names);
    } finally {
      setLoading(false);
    }
  }, []);

  const syncNow = useCallback(async (silent = false) => {
    if (!silent) { setSyncing(true); setSyncMessage(null); }
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch('/api/telnyx/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
        body: JSON.stringify({ days: 30 }),
      });
      const body = await res.json();

      if (!res.ok) {
        setSyncMessage(body.error || 'Sync failed.');
        return;
      }

      setLastSyncedAt(body.syncedAt ?? null);
      setSyncMessage(
        `Synced ${body.charges} charges (${formatCost(body.totalCostUsd)}) and ${body.recordingsAttached} recordings` +
        (body.unmatchedRecords
          ? `. ${body.unmatchedRecords} charges are not linked to a call in this tool, which is usually a call that never connected and cost nothing.`
          : '.'),
      );
      if (body.errors?.length) setSyncMessage((prev) => `${prev} Warnings: ${body.errors.join('; ')}`);
      await loadData();
    } catch {
      setSyncMessage('Sync failed. Check the server log.');
    } finally {
      setSyncing(false);
    }
  }, [loadData]);

  // One bootstrap: read what was synced last, load the rows, and only then decide whether
  // the figures are stale enough to refresh. Deciding before the status arrives is what made
  // the auto-sync and the button race each other on the same window.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      let lastSynced: string | null = null;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/telnyx/sync', { headers: { Authorization: `Bearer ${session?.access_token || ''}` } });
        if (res.ok) {
          const body = await res.json();
          lastSynced = body.lastSyncedAt ?? null;
          if (cancelled) return;
          setLastSyncedAt(lastSynced);
          setTelnyxReady(body.telnyxConfigured !== false);
        }
      } catch {
        // A status read that fails is not worth blocking the page over.
      }

      await loadData();
      if (cancelled) return;

      const stale = !lastSynced || Date.now() - new Date(lastSynced).getTime() > AUTO_SYNC_AFTER_MS;
      if (stale && !autoSyncRan.current) {
        autoSyncRan.current = true;
        await syncNow(true);
      }
    })();

    return () => { cancelled = true; };
  }, [loadData, syncNow]);

  const today = dayValue(new Date());
  const yesterday = dayValue(daysAgo(1));
  const weekStart = dayValue(daysAgo(6));

  const pickDay = (date: string) => {
    setDateFrom(date);
    setDateTo(date);
    setPage(1);
  };

  const applyPreset = (preset: DayPreset) => {
    if (preset === 'today') pickDay(today);
    else if (preset === 'yesterday') pickDay(yesterday);
    else if (preset === 'week') {
      setDateFrom(weekStart);
      setDateTo(today);
      setPage(1);
    } else {
      setDateFrom('');
      setDateTo('');
      setPage(1);
    }
  };

  const activePreset: DayPreset | null =
    !dateFrom && !dateTo ? 'all'
      : dateFrom === today && dateTo === today ? 'today'
        : dateFrom === yesterday && dateTo === yesterday ? 'yesterday'
          : dateFrom === weekStart && dateTo === today ? 'week'
            : null;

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

  const selectedCallerLabel =
    profiles.find((p) => p.id === selectedProfile)?.full_name ||
    profiles.find((p) => p.id === selectedProfile)?.email ||
    '';

  const windowLabel = selectedProfile && selectedCallerLabel
    ? `${selectedCallerLabel}'s calls${rangePhrase ? ` ${rangePhrase}` : ''}`
    : rangePhrase
      ? `calls ${rangePhrase}`
      : 'all calls';

  /*
   * Recorded calls per caller in the chosen dates. The selector is about
   * recordings, so its options carry the number each caller actually has and
   * the ones with none say so instead of looking broken when selected.
   */
  const callerRecordingCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const call of calls) {
      if (!call.caller_id || !call.telnyx_recording_id) continue;
      if (!withinWindow(call.created_at, dateFrom, dateTo)) continue;
      counts[call.caller_id] = (counts[call.caller_id] || 0) + 1;
    }
    return counts;
  }, [calls, dateFrom, dateTo]);

  const totalRecordedInWindow = useMemo(
    () => Object.values(callerRecordingCounts).reduce((sum, n) => sum + n, 0),
    [callerRecordingCounts],
  );

  const callerOptions = useMemo(
    () => [...profiles].sort((a, b) => {
      const diff = (callerRecordingCounts[b.id] || 0) - (callerRecordingCounts[a.id] || 0);
      if (diff !== 0) return diff;
      return (a.full_name || a.email || '').localeCompare(b.full_name || b.email || '');
    }),
    [profiles, callerRecordingCounts],
  );

  const windowCharges = useMemo(
    () => charges.filter((charge) => withinWindow(charge.started_at, dateFrom, dateTo)),
    [charges, dateFrom, dateTo],
  );

  /* The bill for one caller: only charges attached to that caller's calls. */
  const scopedCharges = useMemo(() => {
    if (!selectedProfile) return windowCharges;
    const callerCallIds = new Set(
      calls
        .filter((call) => call.caller_id === selectedProfile && withinWindow(call.created_at, dateFrom, dateTo))
        .map((call) => call.id),
    );
    return windowCharges.filter((charge) => charge.call_log_id && callerCallIds.has(charge.call_log_id));
  }, [windowCharges, calls, selectedProfile, dateFrom, dateTo]);

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return calls.filter((call) => {
      if (!withinWindow(call.created_at, dateFrom, dateTo)) return false;
      if (selectedProfile && call.caller_id !== selectedProfile) return false;
      if (direction !== 'all' && call.direction !== direction) return false;
      if (connectedOnly && !(call.status === 'answered' || call.status === 'completed' || (call.duration_seconds || 0) > 0)) return false;
      if (recordedOnly && !call.telnyx_recording_id) return false;
      if (!q) return true;
      const leadId = call.lead_id ?? call.linkedin_lead_id ?? '';
      return (
        (leadNames[leadId] || '').toLowerCase().includes(q) ||
        (call.to_number || '').toLowerCase().includes(q) ||
        digits(call.to_number).includes(digits(q))
      );
    });
  }, [calls, dateFrom, dateTo, selectedProfile, direction, connectedOnly, recordedOnly, searchQuery, leadNames]);

  const pageCount = Math.max(1, Math.ceil(filteredCalls.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageCalls = filteredCalls.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const recordedCount = filteredCalls.filter((call) => call.telnyx_recording_id).length;

  const playRecording = async (callId: string) => {
    setPlayers((prev) => ({ ...prev, [callId]: { loading: true } }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`/api/recordings/${callId}`, {
        headers: { Authorization: `Bearer ${session?.access_token || ''}` },
      });
      const body = await res.json();
      if (!res.ok) {
        setPlayers((prev) => ({ ...prev, [callId]: { error: body.error || 'Could not load this recording.' } }));
        return;
      }
      setPlayers((prev) => ({ ...prev, [callId]: { url: body.url } }));
    } catch {
      setPlayers((prev) => ({ ...prev, [callId]: { error: 'Could not load this recording.' } }));
    }
  };

  if (loading || authLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="flex items-center gap-3 text-muted">
          <Spinner size="md" />
          <span>Loading recordings and costs...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <div className="eyebrow">calling / recordings</div>
          <h1 className="text-[24px] font-bold text-foreground mt-1">call recordings</h1>
          <p className="text-[11.5px] text-ink-2 mt-1">
            every call Telnyx recorded, and what those calls cost
            {lastSyncedAt ? ` · synced ${new Date(lastSyncedAt).toLocaleString()}` : ' · never synced'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!isAdmin && (
            <span className="text-[10px] tracking-[0.14em] uppercase text-amber bg-amber/10 border border-amber/30 rounded-[3px] px-2 py-1">
              admin only
            </span>
          )}
          <button
            onClick={() => syncNow(false)}
            disabled={syncing}
            className="flex items-center gap-1.5 bg-primary text-primary-foreground hover:brightness-110 disabled:bg-card disabled:text-ink-2 disabled:border disabled:border-border font-bold text-[11.5px] rounded-[3px] px-3 py-2 transition disabled:cursor-not-allowed"
          >
            {syncing ? <Spinner size="sm" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {syncing ? 'syncing...' : 'sync from telnyx'}
          </button>
        </div>
      </div>

      {!telnyxReady && (
        <div className="note mb-4 flex items-center gap-2 bg-amber/10 border-amber/30 text-amber">
          <AlertCircle className="w-4 h-4 shrink-0" />
          TELNYX_ACCESS_TOKEN is not set on the server, so nothing can be pulled.
        </div>
      )}

      {syncMessage && (
        <div className="note mb-4 bg-card border-border text-[11.5px] text-ink-2">{syncMessage}</div>
      )}

      {/* One filter bar for the whole page: the cost panel and the list read the same set. */}
      <div className="panel p-4 mb-4">
        {/* The recordings filter, on its own line with what each caller actually has. */}
        <div className="flex flex-wrap items-center gap-2 pb-3 mb-3 border-b border-border">
          <Mic className="w-3.5 h-3.5 text-ink-3" />
          <label htmlFor="rec-caller" className="text-[11px] text-ink-2">
            Recordings by caller
          </label>
          <select
            id="rec-caller"
            value={selectedProfile}
            onChange={(e) => { setSelectedProfile(e.target.value); setPage(1); }}
            className="bg-card border border-border rounded-lg px-2 py-1 text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary min-w-[260px] [&>option]:bg-secondary [&>option]:text-foreground"
          >
            <option value="">All callers ({totalRecordedInWindow} recordings)</option>
            {callerOptions.map((profile) => {
              const count = callerRecordingCounts[profile.id] || 0;
              return (
                <option key={profile.id} value={profile.id}>
                  {profile.full_name || profile.email} ({count} recording{count === 1 ? '' : 's'})
                </option>
              );
            })}
          </select>
          {selectedProfile && (
            <button
              type="button"
              onClick={() => { setSelectedProfile(''); setPage(1); }}
              className="text-[11px] text-ink-3 hover:text-foreground transition-colors"
            >
              clear
            </button>
          )}
          <span className="text-[11px] text-ink-3">
            {selectedProfile
              ? `only ${selectedCallerLabel}'s recordings`
              : 'every caller, including calls with no caller recorded'}
          </span>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-1.5">
            <label htmlFor="rec-date" className="text-[11px] text-ink-2">Date</label>
            <input
              id="rec-date"
              type="date"
              value={dateFrom === dateTo ? dateFrom : ''}
              onChange={(e) => pickDay(e.target.value)}
              className="bg-card border border-border rounded-lg px-2 py-1 text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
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
            <label className="text-[11px] text-ink-2">From</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
              className="bg-card border border-border rounded-lg px-2 py-1 text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-[11px] text-ink-2">To</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
              className="bg-card border border-border rounded-lg px-2 py-1 text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor="rec-direction" className="text-[11px] text-ink-2">Direction</label>
            <select
              id="rec-direction"
              value={direction}
              onChange={(e) => { setDirection(e.target.value as Direction); setPage(1); }}
              className="bg-card border border-border rounded-lg px-2 py-1 text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary [&>option]:bg-secondary [&>option]:text-foreground"
            >
              <option value="all">Both</option>
              <option value="outbound">Outbound</option>
              <option value="inbound">Inbound</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              placeholder="Lead or number"
              className="bg-card border border-border rounded-lg px-2 py-1 text-[11px] text-foreground placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-primary w-40"
            />
          </div>
          <label className="flex items-center gap-1.5 text-[11px] text-ink-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={connectedOnly}
              onChange={(e) => { setConnectedOnly(e.target.checked); setPage(1); }}
              className="accent-primary"
            />
            Connected only
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-ink-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={recordedOnly}
              onChange={(e) => { setRecordedOnly(e.target.checked); setPage(1); }}
              className="accent-primary"
            />
            Recorded only
          </label>
          {(dateFrom || dateTo || selectedProfile || direction !== 'all' || searchQuery || connectedOnly || recordedOnly) && (
            <button
              onClick={() => {
                setDateFrom(''); setDateTo(''); setSelectedProfile('');
                setDirection('all'); setSearchQuery(''); setConnectedOnly(false); setRecordedOnly(false);
                setPage(1);
              }}
              className="text-[11px] text-ink-2 hover:text-foreground"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      <CostSummary
        charges={scopedCharges}
        calls={filteredCalls as CostCallRow[]}
        profiles={profiles}
        windowLabel={windowLabel}
      />

      <div className="flex items-center justify-between mb-3">
        <p className="text-[11px] text-ink-2">
          {filteredCalls.length} call{filteredCalls.length === 1 ? '' : 's'}
          {recordedCount > 0 ? `, ${recordedCount} with a recording` : ''}
          {rangePhrase ? ` ${rangePhrase}` : ''}
        </p>
      </div>

      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left eyebrow px-4 py-2 font-normal">Date</th>
                <th className="text-left eyebrow px-4 py-2 font-normal">Lead</th>
                <th className="text-left eyebrow px-4 py-2 font-normal">Caller</th>
                <th className="text-left eyebrow px-4 py-2 font-normal">Number</th>
                <th className="text-left eyebrow px-4 py-2 font-normal">Status</th>
                <th className="text-right eyebrow px-4 py-2 font-normal">Talk</th>
                <th className="text-right eyebrow px-4 py-2 font-normal">Billed</th>
                <th className="text-right eyebrow px-4 py-2 font-normal">Cost</th>
                <th className="text-left eyebrow px-4 py-2 font-normal">Recording</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pageCalls.map((call) => {
                const leadId = call.lead_id ?? call.linkedin_lead_id ?? '';
                const lead = leadNames[leadId];
                const caller = profiles.find((p) => p.id === call.caller_id);
                const isInbound = call.direction === 'inbound';
                const player = players[call.id];

                return (
                  <tr key={call.id} className="hover:bg-card align-top">
                    <td className="px-4 py-2.5 text-[11.5px] text-ink-2 whitespace-nowrap">
                      {new Date(call.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] text-foreground">
                      {lead || (isInbound ? call.from_number || 'Unknown' : 'Unknown lead')}
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] text-ink-2">
                      {isInbound ? 'Inbound' : (caller?.full_name || caller?.email || 'Unknown')}
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] text-ink-2 whitespace-nowrap">
                      {isInbound ? call.from_number : call.to_number}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`inline-block whitespace-nowrap text-[10.5px] tracking-[0.06em] uppercase px-2 py-1 rounded-[3px] border ${getStatusColor(call.status)}`}>
                        {getStatusLabel(call.status)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] text-ink-2 text-right">
                      {call.duration_seconds ? formatDuration(call.duration_seconds) : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] text-ink-2 text-right">
                      {call.billed_seconds ? formatDuration(call.billed_seconds) : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-[11.5px] text-foreground text-right">
                      {call.cost_usd != null ? formatCost(Number(call.cost_usd)) : '-'}
                    </td>
                    <td className="px-4 py-2.5">
                      {!call.telnyx_recording_id ? (
                        <span className="text-[11px] text-ink-2">Not recorded</span>
                      ) : player?.url ? (
                        <div className="space-y-1">
                          <audio src={player.url} controls autoPlay className="h-8 w-56 max-w-full" />
                          <a
                            href={player.url}
                            download={`call-${call.id}.mp3`}
                            className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-foreground"
                          >
                            <Download className="w-3 h-3" />
                            Download
                          </a>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <button
                            onClick={() => playRecording(call.id)}
                            disabled={player?.loading}
                            className="inline-flex items-center gap-1.5 text-xs text-accent hover:text-accent disabled:opacity-50"
                          >
                            {player?.loading ? <Spinner size="sm" /> : <Play className="w-3.5 h-3.5" />}
                            {player?.loading ? 'Loading...' : `Play${call.recording_duration_secs ? ` (${formatDuration(call.recording_duration_secs)})` : ''}`}
                          </button>
                          {player?.error && <p className="text-[11px] text-red">{player.error}</p>}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredCalls.length === 0 && (
          <div className="text-center py-12">
            <Phone className="w-12 h-12 text-muted mx-auto mb-3" />
            <p className="text-muted">No calls match these filters.</p>
            <p className="text-[11px] text-ink-2 mt-1">Widen the dates, or run a sync to pull the latest from Telnyx.</p>
          </div>
        )}
      </div>

      {!loading && (
        <Pagination
          page={currentPage}
          pageSize={PAGE_SIZE}
          total={filteredCalls.length}
          itemLabel="calls"
          onPageChange={(next) => {
            setPage(next);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {recordedCount === 0 && filteredCalls.length > 0 && (
        <p className="flex items-center gap-1.5 text-[11px] text-ink-2 mt-4">
          <Mic className="w-3.5 h-3.5" />
          No recordings in this filter. Recording is billed per minute on every recorded call, so it is worth knowing.
        </p>
      )}
    </div>
  );
}
