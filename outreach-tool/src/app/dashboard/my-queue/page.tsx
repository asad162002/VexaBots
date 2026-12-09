'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { type Lead, LeadStatus } from '@/lib/types';
import { Phone, Search, Loader2, Copy, Mail, ExternalLink, TriangleAlert, CalendarClock, X, User } from 'lucide-react';
import { useCall } from '@/components/queue/CallProvider';
import CallPanel from '@/components/queue/CallPanel';
import LeadDetails from '@/components/queue/LeadDetails';
import QueueList from '@/components/queue/QueueList';
import OutcomePanel from '@/components/queue/OutcomePanel';
import TranscriptPanel from '@/components/queue/TranscriptPanel';
import RemoveLeadDialog from '@/components/leads/RemoveLeadDialog';
import { useLiveTranscript } from '@/hooks/use-live-transcript';
import { OUTCOMES, type OutcomeOption } from '@/components/queue/outcome-types';
import { followUpLabel, followUpRank, followUpState } from '@/lib/follow-ups';
import { removeAssignedLeads } from '@/lib/lead-removal';

type CallPhase = 'idle' | 'ringing' | 'in-call' | 'ended';
type CalledFilter = 'all' | 'called' | 'not_called';
type QueueFilter = 'all' | 'google_maps' | 'linkedin' | 'manual';

/** Identity of a lead across both tables: an id alone can collide with a mirror row. */
const leadKey = (l: Lead) => `${l.lead_table || 'leads'}:${l.id}`;

/*
 * The selected lead survives a page unload as well as a filter change. Switching
 * to another browser tab can discard the page, and coming back then started the
 * queue at lead 1 even though the operator was on lead 3.
 */
const SELECTED_KEY_STORAGE = 'vexabots.my-queue.selected-lead';

/**
 * The list the queue renders, as a pure function so a click handler can compute
 * the next list before React applies the filter change. It must stay identical to
 * the `visibleQueue` memo below.
 */
function buildVisibleQueue(ordered: Lead[], source: QueueFilter, query: string): Lead[] {
  let base = ordered;
  if (source === 'google_maps') base = base.filter(l => l.lead_table !== 'linkedin_leads' && l.source !== 'manual');
  else if (source === 'linkedin') base = base.filter(l => l.lead_table === 'linkedin_leads');
  else if (source === 'manual') base = base.filter(l => l.lead_table !== 'linkedin_leads' && l.source === 'manual');

  const q = query.trim().toLowerCase();
  if (!q) return base;
  return base.filter(l =>
    (l.title?.toLowerCase() || '').includes(q) ||
    (l.owner_name?.toLowerCase() || '').includes(q) ||
    (l.phone?.toLowerCase() || '').includes(q) ||
    (l.email?.toLowerCase() || '').includes(q) ||
    (l.linkedin_username?.toLowerCase() || '').includes(q)
  );
}

/** The called / not-called tab, applied to an already source-filtered list. */
function byCalledState(list: Lead[], filter: CalledFilter, called: Set<string>): Lead[] {
  if (filter === 'called') return list.filter(l => called.has(l.id));
  if (filter === 'not_called') return list.filter(l => !called.has(l.id));
  return list;
}

export default function MyQueuePage() {
  // The call provider lives in the dashboard layout now, so every page shares one
  // phone line. A second one here would register a second line and ring twice.
  return <MyQueueInner />;
}

function MyQueueInner() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  /*
   * Selection is stored as lead identity, not as a list position. A position is
   * only meaningful against one exact list: a reload, a tab change or a filter
   * that shifts one row made the old index point at a different lead or past the
   * end. Identity also lets the selection survive a discarded browser tab.
   */
  const [selectedKey, setSelectedKeyState] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.sessionStorage.getItem(SELECTED_KEY_STORAGE);
    } catch {
      return null;
    }
  });

  const setSelectedKey = (key: string | null) => {
    setSelectedKeyState(key);
    try {
      if (key) window.sessionStorage.setItem(SELECTED_KEY_STORAGE, key);
      else window.sessionStorage.removeItem(SELECTED_KEY_STORAGE);
    } catch {
      // Storage can be blocked; the in-memory selection still works.
    }
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOutcome, setSelectedOutcome] = useState<OutcomeOption | null>(null);
  const [notes, setNotes] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  /* The caller-facing "wrong lead" flow: pick a reason, archive it, tell the admin. */
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [calledSet, setCalledSet] = useState<Set<string>>(new Set());
  const [outcomeMap, setOutcomeMap] = useState<Record<string, string>>({});
  const [meetingMap, setMeetingMap] = useState<Record<string, { when: string; link?: string }>>({});
  const [queueFilter, setQueueFilter] = useState<'all' | 'google_maps' | 'linkedin' | 'manual'>('all');
  // A second axis on top of the source filter: has this caller saved an outcome yet.
  const [calledFilter, setCalledFilter] = useState<'all' | 'called' | 'not_called'>('all');
  // id -> display name for the assignee label. Admins only; a member sees only their own leads.
  const [assigneeNames, setAssigneeNames] = useState<Record<string, string>>({});
  /*
   * Whose queue is on screen. '' keeps the existing admin behaviour (every active lead);
   * picking a caller narrows the queue, the called state and the progress counter to that
   * caller. Members never see this control and always get their own leads.
   */
  const [viewUserId, setViewUserId] = useState('');

  const {
    status: callStatus,
    durationSeconds,
    callLogId,
    callInProgress,
    startCall,
    endCall,
    resetCall,
    toggleMute,
    setVolume,
    setMicVolume,
    getCallStreams,
  } = useCall();

  const callPhase: CallPhase =
    callStatus === 'connecting' || callStatus === 'ringing' ? 'ringing' :
    callStatus === 'in-call' || callStatus === 'held' ? 'in-call' :
    callStatus === 'ended' ? 'ended' : 'idle';

  /*
   * Live transcript. It runs only while a call is connected, so a ringing or idle line is
   * not sending audio to a speech API, and it keeps its last output after the call ends so
   * the operator can push it into the notes box before saving the outcome.
   *
   * `hidden` is per call: the operator can fold it away without turning the feature off,
   * and it comes back for the next dial.
   */
  const transcriptActive = callPhase === 'in-call';
  const transcript = useLiveTranscript(transcriptActive, getCallStreams);
  const [hiddenForLead, setHiddenForLead] = useState<string | null>(null);
  const [transcriptCopied, setTranscriptCopied] = useState(false);

  /** Pushes what has been transcribed so far into the outcome notes, appending if the
   *  operator already typed something. That is the real workflow: save the call with a
   *  summary, not retype it. */
  const handleCopyTranscript = () => {
    if (!transcript.text) return;
    setNotes((prev) => (prev.trim() ? `${prev.trim()}\n\n${transcript.text}` : transcript.text));
    setTranscriptCopied(true);
    setTimeout(() => setTranscriptCopied(false), 1600);
  };

  /*
   * Whose leads the queue is built from. The assignee switch narrows the source set first,
   * so every filter, count and index below it keeps behaving exactly as it does today.
   */
  const scopedLeads = useMemo(() => {
    if (!isAdmin || !viewUserId) return leads;
    return leads.filter((l) => l.assigned_to === viewUserId);
  }, [leads, isAdmin, viewUserId]);

  const activeLeads = useMemo(() => {
    return scopedLeads.filter(l => !['not_interested', 'meeting_booked', 'dead'].includes(l.status));
  }, [scopedLeads]);

  /*
   * The order the caller works in. What is overdue comes first, then what is due today, then
   * the rest in the order it loaded. `sort` is stable, so nothing else is reordered by this.
   */
  const orderedQueue = useMemo(() => {
    return [...activeLeads].sort(
      (a, b) => followUpRank(a.next_follow_up_at) - followUpRank(b.next_follow_up_at)
    );
  }, [activeLeads]);

  /* Follow-ups that are owed now, soonest first, whatever the filters are. */
  const dueFollowUps = useMemo(() => {
    return orderedQueue
      .filter((l) => followUpRank(l.next_follow_up_at) < 2)
      .sort(
        (a, b) =>
          new Date(a.next_follow_up_at as string).getTime() -
          new Date(b.next_follow_up_at as string).getTime()
      );
  }, [orderedQueue]);

  /* Source and search first: the called / not-called counts read off what is on screen. */
  const visibleQueue = useMemo(
    () => buildVisibleQueue(orderedQueue, queueFilter, searchQuery),
    [orderedQueue, searchQuery, queueFilter]
  );

  const calledCount = useMemo(
    () => visibleQueue.filter((l) => calledSet.has(l.id)).length,
    [visibleQueue, calledSet]
  );

  const filteredQueue = useMemo(
    () => byCalledState(visibleQueue, calledFilter, calledSet),
    [visibleQueue, calledFilter, calledSet]
  );

  /*
   * The index is derived, never stored. If the selected lead is not in the list
   * the current tab shows, the queue falls back to the first row; the stored
   * identity still restores the selection when that lead reappears in another
   * tab, and survives a reload or a discarded browser tab.
   */
  const selectedIndex = selectedKey
    ? filteredQueue.findIndex((l) => leadKey(l) === selectedKey)
    : -1;
  const currentIndex = selectedIndex >= 0 ? selectedIndex : 0;
  const currentLead = filteredQueue[currentIndex];
  const [todayCalledIds, setTodayCalledIds] = useState<Set<string>>(new Set());

  /* Whose call history the called axis and the progress bar are built from: the caller
   * being viewed, otherwise the signed-in user. */
  const historyProfileId = viewUserId || user?.id || null;

  const loadTodayProgress = async () => {
    if (!historyProfileId) return;
    try {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from('lead_activities')
        .select('lead_id')
        .eq('profile_id', historyProfileId)
        .gte('created_at', startOfDay.toISOString());
      if (error) throw error;
      setTodayCalledIds(new Set((data ?? []).map((d: { lead_id: string }) => d.lead_id)));
    } catch {
      // ignore — fall back to in-memory state
    }
  };

  const progress = todayCalledIds.size;

  /*
   * What this caller has already worked, read from the database instead of from this
   * tab's memory: the called state used to live only in `calledSet`, so a reload made
   * every saved lead look uncalled and re-dialable.
   *
   * lead_activities is NOT a call log. The assignment flow writes rows here too (the
   * cold caller has 16 of them, all "Assigned to Jay"), so only activity_type = 'call'
   * counts as a call. Newest row per lead also restores the outcome label in the list.
   */
  const loadCallHistory = async () => {
    if (!historyProfileId) return;
    try {
      const { data, error } = await supabase
        .from('lead_activities')
        .select('lead_id, content, created_at')
        .eq('profile_id', historyProfileId)
        .eq('activity_type', 'call')
        .order('created_at', { ascending: true });
      if (error) throw error;
      const ids = new Set<string>();
      const labels: Record<string, string> = {};
      for (const row of (data ?? []) as Array<{ lead_id: string; content: string | null }>) {
        ids.add(row.lead_id);
        if (row.content) labels[row.lead_id] = row.content;
      }
      setCalledSet(ids);
      setOutcomeMap(labels);
    } catch {
      // The queue keeps working off this session's saves rather than failing to load.
    }
  };

  useEffect(() => {
    if (authLoading) return;
    loadQueue();
    /*
     * Keyed on the user id, not the user object. Supabase re-emits the session
     * when the browser tab regains focus (token refresh), and a new user object
     * used to refetch the whole queue here. The refetch is harmless now that the
     * selection is identity based, but it is also unnecessary.
     */
  }, [authLoading, isAdmin, user?.id]);

  const loadQueue = async () => {
    setLoading(true);
    try {
      const [leadsRes, liRes] = await Promise.all([
        supabase.from('leads').select('*'),
        supabase.from('linkedin_leads').select('*'),
      ]);
      if (leadsRes.error) throw leadsRes.error;

      // Archived leads must not come back into the queue. The LinkedIn half has
      // always filtered deleted_at; the main table did not, so a lead archived by
      // a caller would reappear here until a reload of the admin pages.
      const gmapLeads = (leadsRes.data ?? [])
        .map((l: Lead): Lead => ({ ...l, lead_table: 'leads' }))
        .filter((l) => !l.deleted_at && l.phone);
      const liLeads: Lead[] = ((liRes.data ?? []) as Array<Record<string, unknown>>)
        .filter((l) => !l.deleted_at && (l.phone as string | null))
        .map((l) => ({
          id: l.id as string,
          owner_id: null,
          title: (l.lead_name as string) || null,
          category_name: null,
          categories: null,
          phone: (l.phone as string) || null,
          address: null,
          city: null,
          postal_code: null,
          country_code: null,
          website: (l.website as string) || null,
          total_score: null,
          reviews_count: null,
          place_id: (l.place_id as string) || null,
          rank: null,
          is_advertisement: null,
          search_string: null,
          url: null,
          opening_hours: null,
          is_24_hours: null,
          permanently_closed: null,
          temporarily_closed: null,
          domain: null,
          owner_name: (l.title as string) || null,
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
          icp_score: null,
          icp_breakdown: null,
          status: 'new' as LeadStatus,
          source: 'linkedin' as const,
          notes: l.notes as string | null,
          meeting_link: null,
          source_details: null,
          last_contacted_at: null,
          // The column exists on both lead tables since 2026-11-22, so a follow-up on a
          // LinkedIn contact is a real date rather than activity history only.
          next_follow_up_at: (l.next_follow_up_at as string) || null,
          assigned_to: l.assigned_to as string | null,
          assigned_at: l.assigned_at as string | null,
          assigned_by: l.assigned_by as string | null,
          created_at: l.created_at as string,
          updated_at: l.updated_at as string,
          lead_table: 'linkedin_leads' as const,
          // Columns only linkedin_leads carries. Dropping them here is why the
          // queue's Lead details showed a contact's phone and little else.
          email: (l.email as string) || null,
          email_status: (l.email_status as string) || null,
          linkedin_url: (l.linkedin_url as string) || null,
          linkedin_username: (l.linkedin_username as string) || null,
        }));

      let merged: Lead[] = [...gmapLeads, ...liLeads];
      // Admins get every active lead (the header says "Viewing as admin"); everyone
      // else gets only what is assigned to them. Merging the two tables dropped the
      // `!isAdmin` half of this rule, which emptied the admin queue entirely.
      if (!isAdmin && user) {
        merged = merged.filter((l) => l.assigned_to === user.id);
      }
      setLeads(merged);
    } catch {
      setError('Failed to load queue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!historyProfileId) return;
    // Switching caller must not leave the previous caller's numbers on screen.
    setTodayCalledIds(new Set());
    setCalledSet(new Set());
    setOutcomeMap({});
    loadTodayProgress();
    loadCallHistory();
  }, [historyProfileId]);

  /*
   * Whose lead is this. An admin's queue is every active lead in the database, so
   * without a name on the card there is no way to tell which leads are the admin's own
   * and which belong to a caller. Members only ever see their own leads, so this is
   * fetched for admins only.
   */
  const loadAssigneeNames = async () => {
    if (!isAdmin) return;
    const { data, error } = await supabase.from('profiles').select('id, full_name, email');
    if (error) return;
    const map: Record<string, string> = {};
    for (const p of (data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>) {
      map[p.id] = p.full_name || p.email || 'Unknown member';
    }
    setAssigneeNames(map);
  };

  useEffect(() => {
    loadAssigneeNames();
  }, [isAdmin]);

  /** Full name of the assignee, or a plain word for nobody. */
  const assigneeName = (id: string | null) =>
    id ? assigneeNames[id] || 'Unknown member' : 'Unassigned';

  /* The assignee switch, in a stable order. Built from the same profile fetch as the
   * assignee labels, so it only exists for an admin. */
  const viewableUsers = useMemo(() => {
    return Object.entries(assigneeNames)
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [assigneeNames]);

  const callEnded = callStatus === 'ended';
  const canSelectOutcome = callEnded || !!meetingMap[currentLead?.id || ''];

  const handleSelectOutcome = (outcome: OutcomeOption) => {
    if (!canSelectOutcome) return;
    setSelectedOutcome(outcome);
  };

  const handleCallEnd = () => {
    loadTodayProgress();
  };

  const handleMeetingBooked = (booking: {
    date: string;
    time: string;
    timezone: string;
    link: string;
  }) => {
    if (!currentLead) return;
    const when = `${booking.date} ${booking.time} (${booking.timezone})`;
    setMeetingMap(m => ({ ...m, [currentLead.id]: { when, link: booking.link } }));
    setOutcomeMap(m => ({ ...m, [currentLead.id]: 'Booked meeting' }));
    setSelectedOutcome(OUTCOMES.find(o => o.status === 'meeting_booked') || null);
    setToast(`Meeting booked for ${when}`);
    setTimeout(() => setToast(null), 2000);
  };

  const handleSave = async () => {
    if (!selectedOutcome || !currentLead || saving || !canSelectOutcome) return;

    // "Call back" requires a follow-up date
    if (selectedOutcome.requiresFollowUp && !followUpDate) {
      setSaveError('Please select a follow-up date.');
      return;
    }

    // Reject dates before today (local calendar day comparison)
    if (followUpDate) {
      const today = new Date().toISOString().split('T')[0];
      if (followUpDate < today) {
        setSaveError('Follow-up date cannot be before today.');
        return;
      }
    }

    setSaving(true);
    setSaveError(null);
    const isLinkedIn = currentLead.lead_table === 'linkedin_leads';
    /*
     * The date is saved for any outcome, not only "Call back". Before this, a caller who typed
     * a date and picked "No answer" lost it silently, because the value was only passed when the
     * outcome itself required a follow-up.
     *
     * A null here means "leave the existing date alone": the function uses `coalesce`, so an
     * outcome saved with no date no longer erases a follow-up that was already scheduled.
     * Clearing a date is its own button on the lead card.
     */
    const followUpIso = followUpDate ? new Date(`${followUpDate}T12:00:00`).toISOString() : null;
    try {
      const { error: fnError } = await supabase.rpc('log_call_outcome', {
        p_lead_id: currentLead.id,
        p_status: isLinkedIn ? null : selectedOutcome.status,
        p_notes: notes || selectedOutcome.label,
        p_follow_up_at: followUpIso,
        p_call_log_id: callLogId || null,
        p_duration_seconds: durationSeconds > 0 ? durationSeconds : null,
        p_lead_table: isLinkedIn ? 'linkedin_leads' : 'leads',
      });
      if (fnError) {
        setSaveError(fnError.message || 'Failed to save.');
        setSaving(false);
        return;
      }
      // The card and the due strip read off local state, so they follow the save rather than
      // waiting for a refetch.
      if (followUpIso) {
        setLeads((rows) =>
          rows.map((l) => (l.id === currentLead.id ? { ...l, next_follow_up_at: followUpIso } : l))
        );
      }
      setCalledSet(s => new Set([...s, currentLead.id]));
      setOutcomeMap(m => ({ ...m, [currentLead.id]: selectedOutcome.label }));
      setToast(`Saved: ${selectedOutcome.label}`);
      setTimeout(() => setToast(null), 2000);
      setSelectedOutcome(null);
      setNotes('');
      setFollowUpDate('');
      /*
       * Move to the next lead by identity. With "Not called" on, the saved lead
       * drops out and the next one slides into its place; a stored identity
       * handles that case and the plain advance with the same line. On the last
       * lead there is nothing to advance to, so it stays selected.
       */
      const nextLead = filteredQueue[currentIndex + 1] ?? null;
      setSelectedKey(
        nextLead ? leadKey(nextLead) : currentLead ? leadKey(currentLead) : null
      );
      // The next lead is dialed from the same panel, so the finished call is cleared
      // here and its call log id is not carried onto the next outcome.
      resetCall();
    } catch {
      setSaveError('Failed to save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  /**
   * Clearing a follow-up is deliberate, and it is its own function rather than a null passed to
   * the outcome save: the database writes an activity row saying the date came off, so the log
   * shows a decision rather than a date quietly disappearing.
   */
  const handleClearFollowUp = async () => {
    if (!currentLead) return;
    const { error: clearError } = await supabase.rpc('clear_lead_follow_up', {
      p_lead_id: currentLead.id,
      p_lead_table: currentLead.lead_table === 'linkedin_leads' ? 'linkedin_leads' : 'leads',
    });
    if (clearError) {
      setError(clearError.message || 'Failed to clear the follow-up date.');
      return;
    }
    setLeads((rows) =>
      rows.map((l) => (l.id === currentLead.id ? { ...l, next_follow_up_at: null } : l))
    );
    setToast('Follow-up date cleared');
    setTimeout(() => setToast(null), 2000);
  };

  /**
   * A caller removing a lead they were assigned. The API archives the row rather
   * than erasing it, so the admin keeps it in Deleted Leads with the reason and
   * the caller's name on it, and the activity feed records the decision. The
   * queue drops the row locally so the next lead is on screen immediately.
   */
  const handleRemoveLead = async (reason: string, note: string) => {
    if (!currentLead || removeBusy) return;

    const removedId = currentLead.id;
    const table = currentLead.lead_table === 'linkedin_leads' ? 'linkedin_leads' : 'leads';

    setRemoveBusy(true);
    setRemoveError(null);
    const result = await removeAssignedLeads({
      leadIds: [removedId],
      leadTable: table,
      reason,
      note,
    });
    setRemoveBusy(false);

    if (!result.ok) {
      setRemoveError(result.error);
      return;
    }

    // The finished call belongs to the lead being removed, so it is cleared
    // rather than carried onto the one that slides into this slot.
    if (!callInProgress) resetCall();
    setRemoveOpen(false);
    setLeads((rows) =>
      rows.filter((l) => !(l.id === removedId && (l.lead_table ?? 'leads') === table))
    );
    // Stay on the row that takes the removed lead's place, or on the previous
    // one when the removed lead was last.
    const survivor = filteredQueue[currentIndex + 1] ?? filteredQueue[currentIndex - 1] ?? null;
    setSelectedKey(survivor ? leadKey(survivor) : null);
    setToast('Lead removed, the admin can see the reason');
    setTimeout(() => setToast(null), 2500);
  };

  /** Jump from a due follow-up to that lead, whichever filter is on. */
  const openFollowUp = (lead: Lead) => {
    const present = orderedQueue.some(
      (l) => l.id === lead.id && l.lead_table === lead.lead_table
    );
    if (!present) return;
    setQueueFilter('all');
    setCalledFilter('all');
    setSearchQuery('');
    if (!callInProgress) resetCall();
    setSelectedKey(leadKey(lead));
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (authLoading || saving) return;
      const active = document.activeElement;
      if (active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT')) {
        return;
      }
      if (e.key >= '1' && e.key <= '7' && canSelectOutcome) {
        e.preventDefault();
        const outcome = OUTCOMES.find(o => o.key === parseInt(e.key));
        if (outcome) handleSelectOutcome(outcome);
      }
      if (e.key.toLowerCase() === 'm' && (callPhase === 'ringing' || callPhase === 'in-call')) {
        e.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [callPhase, canSelectOutcome, currentLead, saving, authLoading, toggleMute]);

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-16 bg-background">
        <div className="text-muted text-sm">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center py-16 bg-background">
        <div className="text-muted text-sm">Redirecting to login...</div>
      </div>
    );
  }

  if (loading && leads.length === 0) {
    return (
      <div className="flex items-center justify-center py-16 bg-background">
        <div className="text-muted text-sm">Loading queue...</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-foreground">My Queue</h1>
              {isAdmin && (
                <span className="inline-flex items-center px-2.5 py-0.5 text-xs font-medium text-amber bg-amber/10 border border-amber/30 rounded-full">
                  {viewUserId ? `Viewing ${assigneeName(viewUserId)}'s queue` : 'Viewing as admin'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              <div className="h-2 flex-1 max-w-xs bg-[var(--panel-2)] rounded-full overflow-hidden">
                <div className="h-full bg-primary rounded-full" style={{ width: `${activeLeads.length > 0 ? (progress / activeLeads.length) * 100 : 0}%` }}></div>
              </div>
              <p className="text-[11.5px] text-ink-2">{progress} of {activeLeads.length} called today</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <select
                value={viewUserId}
                onChange={(e) => { setViewUserId(e.target.value); setSelectedKey(null); }}
                aria-label="Whose queue to show"
                className="bg-card border border-border rounded-lg px-3 py-2 text-[11.5px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary [&>option]:bg-secondary [&>option]:text-foreground"
              >
                <option value="">All leads</option>
                {viewableUsers.map((u) => (
                  <option key={u.id} value={u.id}>{u.label}</option>
                ))}
              </select>
            )}
            <div className="flex items-center bg-card border border-border rounded-lg p-0.5">
              {([
                { key: 'all', label: 'All', count: visibleQueue.length },
                { key: 'not_called', label: 'Not called', count: visibleQueue.length - calledCount },
                { key: 'called', label: 'Called', count: calledCount },
              ] as const).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setCalledFilter(opt.key)}
                  aria-pressed={calledFilter === opt.key}
                  className={`px-3 py-1.5 rounded-md text-sm transition ${
                    calledFilter === opt.key
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'text-muted hover:text-foreground'
                  }`}
                >
                  {opt.label} ({opt.count})
                </button>
              ))}
            </div>
            <select
              value={queueFilter}
              onChange={(e) => setQueueFilter(e.target.value as QueueFilter)}
              className="bg-card border border-border rounded-lg px-3 py-2 text-[11.5px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary [&>option]:bg-secondary [&>option]:text-foreground"
            >
              <option value="all">All Leads</option>
              <option value="google_maps">Google Maps</option>
              <option value="linkedin">LinkedIn</option>
              <option value="manual">Manual</option>
            </select>
          </div>
          </div>

        {error && (
          <div className="mb-4 p-3 bg-red/30 border border-red/30 rounded-xl text-sm text-red">{error}</div>
        )}

        {toast && (
          <div className="mb-4 p-3 bg-lime/30 border border-lime/30 rounded-xl text-sm text-lime">{toast}</div>
        )}

        {/*
          What is owed, above the queue rather than buried in one lead's history. A caller sees
          their own; an admin sees the set the queue is already showing them.
        */}
        {dueFollowUps.length > 0 && (
          <div className="mb-4 bg-[var(--panel)] border border-amber/30 rounded-xl p-3">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-amber" />
                <span className="text-sm font-medium text-foreground">
                  Follow-ups due ({dueFollowUps.length})
                </span>
              </div>
              <Link href="/dashboard/follow-ups" className="text-xs text-accent hover:underline">
                See all follow-ups
              </Link>
            </div>
            <div className="space-y-1">
              {dueFollowUps.slice(0, 5).map((lead) => (
                <button
                  key={`${lead.lead_table}:${lead.id}`}
                  onClick={() => openFollowUp(lead)}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg bg-[var(--panel-2)] hover:bg-[var(--panel-3)] text-left transition"
                >
                  <span className="text-[11px] text-foreground truncate">
                    {lead.title || lead.owner_name || 'Untitled'}
                  </span>
                  <span
                    className={`text-[11px] shrink-0 ${
                      followUpState(lead.next_follow_up_at) === 'overdue'
                        ? 'text-red'
                        : 'text-amber'
                    }`}
                  >
                    {followUpLabel(lead.next_follow_up_at as string)}
                  </span>
                </button>
              ))}
              {dueFollowUps.length > 5 && (
                <p className="text-[11px] text-muted px-2.5 pt-1">
                  {dueFollowUps.length - 5} more on the follow-ups page.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Left: Queue */}
          <QueueList
            leads={filteredQueue}
            activeLeads={activeLeads}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            currentIndex={currentIndex}
            calledSet={calledSet}
            outcomeMap={outcomeMap}
            showAssignee={isAdmin}
            assigneeNames={assigneeNames}
            callPhase={callPhase}
            onSelect={(index) => {
              // Picking another lead by hand clears a finished call too, but never
              // interrupts one that is still running.
              if (!callInProgress) resetCall();
              const picked = filteredQueue[index];
              setSelectedKey(picked ? leadKey(picked) : null);
            }}
          />

          {/* Center: Lead details + CallPanel */}
          <div className="flex flex-col gap-3 min-w-0">
            {currentLead ? (
              <>
                <div className="panel p-3">
                  <div className="flex justify-between gap-8 items-start">
                    <div className="min-w-0">
                      <div className="font-medium text-foreground text-[15px]">{currentLead.title || 'Untitled Business'}</div>
                      {currentLead.owner_name && (
                        <p className="text-[11px] text-ink-2 mt-1">
                          {currentLead.owner_name}
                          {currentLead.owner_role && ` · ${currentLead.owner_role}`}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => { setRemoveError(null); setRemoveOpen(true); }}
                        disabled={callInProgress}
                        title={callInProgress ? 'Finish the call before removing this lead' : 'This lead is not relevant, remove it from my queue'}
                        className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-[3px] border border-red/35 text-red hover:bg-red/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <TriangleAlert className="w-3 h-3" />
                        not relevant
                      </button>
                      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-[3px] font-bold bg-[var(--panel-2)] text-amber border border-amber/30">
                        {currentLead.source.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 mt-3">
                    {isAdmin && (
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[var(--panel-2)] border border-[rgba(255,255,255,0.06)] ${
                          currentLead.assigned_to ? 'text-accent' : 'text-amber'
                        }`}
                        title="This queue shows every lead because you are an admin"
                      >
                        <User className="w-3 h-3" />
                        {currentLead.assigned_to
                          ? currentLead.assigned_to === user?.id
                            ? 'Assigned to you'
                            : `Assigned to ${assigneeName(currentLead.assigned_to)}`
                          : 'Unassigned'}
                      </span>
                    )}
                    {currentLead.city && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[var(--panel-2)] text-muted border border-[rgba(255,255,255,0.06)]">
                        📍 {currentLead.city}
                      </span>
                    )}
                    {currentLead.category_name && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[var(--panel-2)] text-muted border border-[rgba(255,255,255,0.06)]">
                        🏷️ {currentLead.category_name}
                      </span>
                    )}
                    {currentLead.reviews_count && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-[var(--panel-2)] text-muted border border-[rgba(255,255,255,0.06)]">
                        ⭐ {currentLead.total_score} ({currentLead.reviews_count} reviews)
                      </span>
                    )}
                  </div>

                  {currentLead.next_follow_up_at && (
                    <div className="flex items-center gap-2 mt-2">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full border ${
                          followUpState(currentLead.next_follow_up_at) === 'overdue'
                            ? 'bg-red/10 text-red border-red/30'
                            : followUpState(currentLead.next_follow_up_at) === 'today'
                              ? 'bg-amber/10 text-amber border-amber/30'
                              : 'bg-[var(--panel-2)] text-muted border-[rgba(255,255,255,0.06)]'
                        }`}
                      >
                        <CalendarClock className="w-3 h-3" />
                        {followUpLabel(currentLead.next_follow_up_at)}
                      </span>
                      <button
                        onClick={handleClearFollowUp}
                        className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-foreground transition"
                        title="Clear this follow-up date"
                      >
                        <X className="w-3 h-3" />
                        Clear
                      </button>
                    </div>
                  )}

                  {(currentLead.website || currentLead.email || currentLead.linkedin_url) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                      {currentLead.website && (
                        <a
                          href={currentLead.website.startsWith('http') ? currentLead.website : `https://${currentLead.website}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-accent hover:text-accent"
                        >
                          {currentLead.website}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {currentLead.email && (
                        <a
                          href={`mailto:${currentLead.email}`}
                          className="inline-flex items-center gap-1 text-xs text-accent hover:text-accent break-all"
                        >
                          <Mail className="w-3 h-3" />
                          {currentLead.email}
                        </a>
                      )}
                      {currentLead.linkedin_url && (
                        <a
                          href={currentLead.linkedin_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-accent hover:text-accent"
                        >
                          <ExternalLink className="w-3 h-3" />
                          LinkedIn profile
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <CallPanel
                  lead={currentLead}
                  onCallEnd={handleCallEnd}
                  onMeetingBooked={handleMeetingBooked}
                />

                {hiddenForLead !== (currentLead?.id ?? null) && (
                  <TranscriptPanel
                    active={transcriptActive}
                    lines={transcript.lines}
                    status={transcript.status}
                    error={transcript.error}
                    remainingSeconds={transcript.remainingSeconds}
                    sentSeconds={transcript.sentSeconds}
                    canCopy={!!transcript.text}
                    copied={transcriptCopied}
                    onCopy={handleCopyTranscript}
                    onClear={transcript.clear}
                    onHide={() => setHiddenForLead(currentLead?.id ?? null)}
                  />
                )}

                {meetingMap[currentLead.id] && (
                  <div className="mt-2 p-3 bg-lime/10 border border-lime/30 rounded-xl text-sm text-lime flex items-center justify-between">
                    <span>✓ Meeting booked: {meetingMap[currentLead.id].when}</span>
                    {meetingMap[currentLead.id].link && (
                      <a
                        href={meetingMap[currentLead.id].link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-2 text-xs text-lime underline"
                      >
                        Open booking
                      </a>
                    )}
                  </div>
                )}

                <LeadDetails lead={currentLead} />
              </>
            ) : (
              <div className="panel p-5">
                <p className="text-[11.5px] text-ink-2">Select a lead from the queue.</p>
              </div>
            )}
          </div>

          {/* Right: After the Call */}
          <OutcomePanel
            outcomes={OUTCOMES}
            selectedOutcome={selectedOutcome}
            onSelectOutcome={handleSelectOutcome}
            canSelectOutcome={canSelectOutcome}
            callPhase={callPhase}
            notes={notes}
            onNotesChange={setNotes}
            followUpDate={followUpDate}
            onFollowUpDateChange={setFollowUpDate}
            saveError={saveError}
            saving={saving}
            onSave={handleSave}
          />
        </div>

        {removeOpen && (
          <RemoveLeadDialog
            leadTitle={currentLead?.title || currentLead?.owner_name || 'This lead'}
            busy={removeBusy}
            error={removeError}
            onCancel={() => {
              if (removeBusy) return;
              setRemoveOpen(false);
              setRemoveError(null);
            }}
            onConfirm={handleRemoveLead}
          />
        )}
      </div>
    </div>
  );
}
