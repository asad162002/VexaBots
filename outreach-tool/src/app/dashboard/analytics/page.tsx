'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import Spinner from '@/components/ui/spinner';
import AnalyticsHeader from '@/components/dashboard/AnalyticsHeader';
import TeamPerformanceCard from '@/components/dashboard/TeamPerformanceCard';
import TeamConversionFunnel from '@/components/dashboard/TeamConversionFunnel';
import MemberFunnel from '@/components/dashboard/MemberFunnel';
import LinkedInContactsCard from '@/components/dashboard/LinkedInContactsCard';
import ActivityLogList from '@/components/dashboard/ActivityLogList';
import DistributionChart, { STATUS_FILL, SOURCE_FILL } from '@/components/dashboard/DistributionChart';
import {
  type MemberStats, type ConversionFunnel, type StatusDistribution,
  type SourceDistribution, type LeadWithDetails, type ActivityEntry,
  type LinkedInContact, type LinkedInSummary,
  computeFunnel, computeLinkedInSummary, LINKEDIN_COHORT_LABEL, EMPTY_STATUS, SOURCE_LABELS,
} from '@/components/dashboard/analytics-types';
import { BarChart3 } from 'lucide-react';

export default function AnalyticsPage() {
  const { user, isAdmin } = useAuth();
  const [memberStats, setMemberStats] = useState<MemberStats[]>([]);
  const [allLeads, setAllLeads] = useState<LeadWithDetails[]>([]);
  const [allContacts, setAllContacts] = useState<LinkedInContact[]>([]);
  const [activityLog, setActivityLog] = useState<ActivityEntry[]>([]);
  const [leadsReceivedLog, setLeadsReceivedLog] = useState<ActivityEntry[]>([]);
  const [personalFunnel, setPersonalFunnel] = useState<ConversionFunnel | null>(null);
  const [linkedinSummary, setLinkedinSummary] = useState<LinkedInSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<string>('all');

  /*
   * The distribution charts are sliced in the browser, not by another query: the page
   * already holds every lead row for the selected date range, so source and caller just
   * narrow that same set. Counts, bars and the share strip are drawn from one array, so
   * they cannot disagree with each other.
   */
  const [distSource, setDistSource] = useState<string>('all');
  const [distCaller, setDistCaller] = useState<string>('all');

  const cohortValue = LINKEDIN_COHORT_LABEL;

  const distLeads = useMemo(
    () =>
      allLeads.filter((lead) => {
        if (distSource === cohortValue) return false;
        if (distSource !== 'all' && lead.source !== distSource) return false;
        if (distCaller === 'unassigned') return !lead.assigned_to;
        if (distCaller !== 'all' && lead.assigned_to !== distCaller) return false;
        return true;
      }),
    [allLeads, distSource, distCaller, cohortValue]
  );

  const distContacts = useMemo(
    () =>
      allContacts.filter((contact) => {
        if (distSource !== 'all' && distSource !== cohortValue) return false;
        if (distCaller === 'unassigned') return !contact.assigned_to;
        if (distCaller !== 'all' && contact.assigned_to !== distCaller) return false;
        return true;
      }),
    [allContacts, distSource, distCaller, cohortValue]
  );

  /** Status mix of the filtered Google Maps / manual / CSV leads. */
  const statusDistribution: StatusDistribution[] = useMemo(() => {
    const counts: Record<string, number> = {};
    distLeads.forEach((lead) => {
      counts[lead.status] = (counts[lead.status] || 0) + 1;
    });
    const total = distLeads.length;
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([status, count]) => ({
        status: status as keyof typeof EMPTY_STATUS,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);
  }, [distLeads]);

  /** Where the filtered leads (and the LinkedIn cohort) came from. */
  const sourceDistribution: SourceDistribution[] = useMemo(() => {
    const counts: Record<string, number> = {};
    distLeads.forEach((lead) => {
      const src = lead.source || 'unknown';
      counts[src] = (counts[src] || 0) + 1;
    });
    if (distContacts.length > 0) {
      counts[LINKEDIN_COHORT_LABEL] = distContacts.length;
    }
    const total = distLeads.length + distContacts.length;
    return Object.entries(counts)
      .map(([source, count]) => ({
        source,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);
  }, [distLeads, distContacts]);

  const distTotal = distLeads.length + distContacts.length;

  const sourceOptions = useMemo(
    () => (Array.from(new Set(allLeads.map((lead) => lead.source).filter(Boolean))) as string[]).sort(),
    [allLeads]
  );

  const callerOptions = useMemo(
    () => memberStats.filter((m) => m.leads_assigned + m.linkedin_assigned > 0),
    [memberStats]
  );

  useEffect(() => {
    fetchAnalytics();
  }, [dateFilter]);

  const fetchAnalytics = async () => {
    setLoading(true);
    setError(null);

    try {
      // Fetch profiles and leads
      const { data: profiles, error: profilesError } = await supabase.from('profiles').select('*');
      if (profilesError) throw profilesError;

      let leadsQuery = supabase
        .from('leads')
        .select('id, title, status, source, category_name, assigned_to, assigned_at, assigned_by, updated_at')
        // Archived leads are not part of the book any more. Every other page filters
        // them out (My Queue, Follow-ups, LinkedIn Leads, the dashboard); this tab was
        // the last one still counting them, which also left it disagreeing with the
        // LinkedIn query below, which has always excluded its archived rows.
        .is('deleted_at', null);

      if (!isAdmin && user?.id) {
        leadsQuery = leadsQuery.eq('assigned_to', user.id);
      }

      // Apply date filter
      const now = new Date();
      let pastDate: Date | null = null;
      if (dateFilter === '24h') {
        pastDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      } else if (dateFilter === '7d') {
        pastDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      } else if (dateFilter === '30d') {
        pastDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      }
      if (pastDate) {
        leadsQuery = leadsQuery.gte('assigned_at', pastDate.toISOString());
      }

      const { data: leads, error: leadsError } = await leadsQuery;
      if (leadsError) throw leadsError;

      /*
       * LinkedIn contacts live in their own table, so the `leads` query above never
       * returns them. That is why this tab only ever showed Google Maps numbers. They
       * are counted as their own cohort rather than merged into the status figures,
       * because `linkedin_leads` has no `status` column to merge on.
       */
      let linkedinQuery = supabase
        .from('linkedin_leads')
        .select('id, lead_name, title, email, email_status, phone, source, assigned_to, assigned_at, created_at')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      // A member sees the contacts that are theirs, by the same rule the LinkedIn Leads
      // page applies: the contact is assigned to them.
      if (!isAdmin && user?.id) {
        linkedinQuery = linkedinQuery.eq('assigned_to', user.id);
      }
      if (pastDate) {
        linkedinQuery = linkedinQuery.gte('assigned_at', pastDate.toISOString());
      }

      const { data: linkedinContacts, error: linkedinError } = await linkedinQuery;
      if (linkedinError) throw linkedinError;

      const contacts = (linkedinContacts ?? []) as unknown as LinkedInContact[];

      /*
       * What happened on a LinkedIn contact is only in the call log: the outcome RPC
       * writes the result onto the activity row instead of a status onto the contact.
       */
      let outcomesQuery = supabase
        .from('lead_activities')
        .select('content')
        .eq('lead_table', 'linkedin_leads')
        .eq('activity_type', 'call');
      if (pastDate) {
        outcomesQuery = outcomesQuery.gte('created_at', pastDate.toISOString());
      }
      const { data: linkedinActivities, error: linkedinActivityError } = await outcomesQuery;
      if (linkedinActivityError) {
        console.error('Error fetching LinkedIn call outcomes:', linkedinActivityError.message);
      }

      const callOutcomes = (linkedinActivities ?? [])
        .map((row) => (row as { content: string | null }).content ?? '');

      setLinkedinSummary(computeLinkedInSummary(contacts, callOutcomes));

      // Fetch activity log. lead_id or linkedin_lead_id is set depending on
      // which table the assignment targeted.
      const { data: activityData, error: activityError } = await supabase
        .from('assignment_history')
        .select('lead_id, linkedin_lead_id, assigned_to, assigned_by, assigned_at, previous_assignee, notes')
        .order('assigned_at', { ascending: false })
        .limit(20);

      if (activityError) {
        console.error('Error fetching activity:', activityError.message);
      }

      // A stable key per row; LinkedIn rows have no lead_id.
      const entryKey = (entry: { id?: string | null; lead_id: string | null; linkedin_lead_id: string | null; assigned_at: string | null }) =>
        `${entry.lead_id ?? entry.linkedin_lead_id ?? 'unknown'}_${entry.assigned_at}`;

      // Process activity entries
      const profileMap: Record<string, any> = {};
      (profiles || []).forEach((p) => {
        if (!profileMap[p.id]) profileMap[p.id] = p;
      });

      const myActivity: ActivityEntry[] = [];
      const myReceived: ActivityEntry[] = [];
      if (activityData && user?.id) {
        activityData.forEach(entry => {
          if (entry.assigned_to === user.id && entry.assigned_by && entry.assigned_by !== user.id) {
            const adminName = profileMap[entry.assigned_by]?.email || 'Admin';
            myReceived.push({
              id: entryKey(entry) + '_received',
              action: 'assigned',
              description: `${adminName} assigned you a lead: ${entry.notes || 'New lead assigned'}`,
              timestamp: entry.assigned_at,
            });
          }
          if (entry.assigned_by === user.id) {
            const assigneeName = profileMap[entry.assigned_to]?.email || 'Unknown';
            myActivity.push({
              id: entryKey(entry) + '_assigned',
              action: 'assigned',
              description: `Assigned lead to ${assigneeName}`,
              timestamp: entry.assigned_at,
            });
          }
        });
      }

      const adminActivity: ActivityEntry[] = [];
      if (isAdmin && activityData) {
        activityData.forEach(entry => {
          if (entry.assigned_by && entry.assigned_by !== entry.assigned_to) {
            const assignerName = profileMap[entry.assigned_by]?.email || 'Someone';
            const assigneeName = profileMap[entry.assigned_to]?.email || 'Unknown';
            adminActivity.push({
              id: entryKey(entry) + '_team',
              action: 'assigned',
              description: `${assignerName} assigned a lead to ${assigneeName}`,
              timestamp: entry.assigned_at,
            });
          }
        });
      }

      setActivityLog(isAdmin ? adminActivity : myActivity);
      setLeadsReceivedLog(myReceived);

      if (isAdmin) {
        // Build member stats
        const memberMap: Record<string, MemberStats> = {};
        // Build deduped profile list
        const seenIds = new Set<string>();
        const dedupedProfiles = (profiles || []).filter(p => {
          if (seenIds.has(p.id)) return false;
          seenIds.add(p.id);
          return true;
        });
        dedupedProfiles.forEach((profile) => {
          memberMap[profile.id] = {
            id: profile.id,
            full_name: profile.full_name,
            email: profile.email,
            role: profile.role,
            leads_assigned: 0,
            leads_by_status: { ...EMPTY_STATUS },
            total_leads: 0,
            funnel: { total: 0, new: 0, contacted: 0, interested: 0, send_info: 0, meeting_booked: 0, dead: 0, not_interested: 0 },
            linkedin_assigned: 0,
          };
        });

        const memberLeads: Record<string, LeadWithDetails[]> = {};
        (leads || []).forEach((lead) => {
          if (lead.assigned_to && memberMap[lead.assigned_to]) {
            memberMap[lead.assigned_to].leads_assigned += 1;
            memberMap[lead.assigned_to].total_leads += 1;
            memberMap[lead.assigned_to].leads_by_status[lead.status as keyof typeof EMPTY_STATUS] =
              (memberMap[lead.assigned_to].leads_by_status[lead.status as keyof typeof EMPTY_STATUS] || 0) + 1;
            if (!memberLeads[lead.assigned_to]) memberLeads[lead.assigned_to] = [];
            memberLeads[lead.assigned_to].push(lead);
          }
        });

        // LinkedIn contacts a member is holding. Counted on the card but kept out of
        // `leads_assigned`, whose funnel denominator only means something for leads
        // that carry a status.
        contacts.forEach((contact) => {
          if (contact.assigned_to && memberMap[contact.assigned_to]) {
            memberMap[contact.assigned_to].linkedin_assigned += 1;
          }
        });

        Object.keys(memberMap).forEach((id) => {
          memberMap[id].funnel = computeFunnel(memberLeads[id] || []);
        });

        // Sorted by everything the member holds, so a caller whose book is LinkedIn
        // contacts does not sink to the bottom of the team list.
        const memberArray = Object.values(memberMap).sort(
          (a, b) => (b.leads_assigned + b.linkedin_assigned) - (a.leads_assigned + a.linkedin_assigned)
        );
        setMemberStats(memberArray);

        /*
         * Rows are kept in state so the distribution charts below can be re-sliced by
         * source and caller in the browser, without another round trip. The LinkedIn
         * contacts are folded into the source chart as one cohort rather than split by
         * their own `source` column: that column holds import tags ("Cold",
         * "apollo_enrichment") which describe how the contact was collected, not which
         * pipeline it belongs to.
         */
        setAllLeads((leads || []) as unknown as LeadWithDetails[]);
        setAllContacts(contacts);
      } else {
        setMemberStats([]);
        setAllLeads((leads || []) as unknown as LeadWithDetails[]);
        setAllContacts(contacts);
        setPersonalFunnel(computeFunnel(leads || []));
      }
    } catch (err: any) {
      console.error('Error fetching analytics:', err);
      setError('Failed to load analytics data.');
    } finally {
      setLoading(false);
    }
  };

  const STATUS_LABELS_MAP: Record<string, string> = {
    new: 'New', contacted: 'Contacted', interested: 'Interested',
    not_interested: 'Not Interested', send_info: 'Send Info',
    meeting_booked: 'Meeting Booked', dead: 'Dead',
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="flex items-center gap-3 text-muted">
          <Spinner size="md" />
          <span>Loading analytics...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red/10 border border-red/30 rounded-xl p-4 text-sm text-red">
        {error}
      </div>
    );
  }

  // What the tab is reporting on across both lead tables, so the header count matches
  // the sections below rather than describing the Google Maps table alone.
  const statusTrackedLeads = isAdmin
    ? memberStats.reduce((sum, m) => sum + m.leads_assigned, 0)
    : (personalFunnel?.total || 0);

  return (
    <div className="space-y-6">
      <AnalyticsHeader
        isAdmin={isAdmin}
        dateFilter={dateFilter}
        setDateFilter={setDateFilter}
        leadsCount={statusTrackedLeads + (linkedinSummary?.total || 0)}
      />

      {/* Team Performance Cards */}
      {isAdmin && memberStats.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-ink-3" />
            <h2 className="text-[12px] font-bold text-foreground">team performance</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {memberStats.map((member) => (
              <TeamPerformanceCard key={member.id} member={member} allFunnelData={member.funnel} />
            ))}
          </div>
        </div>
      )}

      {/* Team Conversion Funnel */}
      {isAdmin && memberStats.length > 0 && (
        <TeamConversionFunnel memberStats={memberStats} />
      )}

      {/* Member Personal Stats */}
      {!isAdmin && (
        <MemberFunnel funnel={personalFunnel || {
          total: 0, new: 0, contacted: 0, interested: 0,
          send_info: 0, meeting_booked: 0, dead: 0, not_interested: 0,
        }} />
      )}

      {/* Lead distribution: status mix and source mix, with their own filters. They read
          from the rows already in state, so they slice without another query. */}
      {isAdmin && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-ink-3" />
            <h2 className="text-[12px] font-bold text-foreground">lead distribution</h2>
          </div>

          <div className="panel px-4 py-3 mb-3 flex flex-wrap items-end gap-3">
            <div>
              <label className="eyebrow block mb-1.5">source</label>
              <select
                value={distSource}
                onChange={(e) => setDistSource(e.target.value)}
                className="field w-[180px]"
              >
                <option value="all">all sources</option>
                {sourceOptions.map((s) => (
                  <option key={s} value={s}>
                    {SOURCE_LABELS[s] || s.replace(/_/g, ' ')}
                  </option>
                ))}
                <option value={cohortValue}>{LINKEDIN_COHORT_LABEL}</option>
              </select>
            </div>

            <div>
              <label className="eyebrow block mb-1.5">caller</label>
              <select
                value={distCaller}
                onChange={(e) => setDistCaller(e.target.value)}
                className="field w-[220px]"
              >
                <option value="all">every caller</option>
                {callerOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.email}
                  </option>
                ))}
                <option value="unassigned">unassigned</option>
              </select>
            </div>

            <div className="flex-1" />

            <div className="text-[10.5px] text-ink-2">
              <span className="text-foreground font-bold">{distTotal}</span> lead
              {distTotal === 1 ? '' : 's'} in view
            </div>

            {(distSource !== 'all' || distCaller !== 'all') && (
              <button
                onClick={() => {
                  setDistSource('all');
                  setDistCaller('all');
                }}
                className="text-[11px] text-ink-2 hover:text-primary transition-colors"
              >
                reset
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <DistributionChart
              title="status mix"
              total={distLeads.length}
              items={statusDistribution.map((item) => ({
                key: item.status,
                label: STATUS_LABELS_MAP[item.status] || item.status,
                count: item.count,
                percentage: item.percentage,
                color: STATUS_FILL[item.status] || 'var(--ink-2)',
              }))}
            />
            <DistributionChart
              title="source mix"
              total={distTotal}
              items={sourceDistribution.map((item, i) => ({
                key: item.source,
                label:
                  item.source === cohortValue
                    ? LINKEDIN_COHORT_LABEL
                    : SOURCE_LABELS[item.source] || item.source.replace(/_/g, ' '),
                count: item.count,
                percentage: item.percentage,
                color:
                  item.source === cohortValue
                    ? 'var(--cyan)'
                    : SOURCE_FILL[i % SOURCE_FILL.length],
              }))}
            />
          </div>
        </div>
      )}

      {/* LinkedIn Contacts. Its own section because these contacts have no status, so
          they cannot be folded into the funnel or the status distribution above. */}
      {linkedinSummary && linkedinSummary.total > 0 && (
        <LinkedInContactsCard summary={linkedinSummary} isAdmin={isAdmin} />
      )}

      {/* Activity Log */}
      <ActivityLogList
        title={isAdmin ? 'Team Activity Log' : 'Recent Activity'}
        description={
          isAdmin
            ? 'Recent lead assignments across your team.'
            : 'Recent leads assigned to you by admins and your activity.'
        }
        activityLog={activityLog}
        leadsReceivedLog={leadsReceivedLog}
        showReceived={!isAdmin}
      />
    </div>
  );
}
