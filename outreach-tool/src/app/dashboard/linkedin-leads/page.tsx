'use client';

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, Filter, Users, Mail, ExternalLink, Copy, Shield, Trash2, Phone, Globe } from 'lucide-react';
import Spinner from '@/components/ui/spinner';
import Pagination from '@/components/ui/pagination';
import { useAuth } from '@/lib/auth-context';
import { useBulkSelection } from '@/hooks/use-bulk-selection';
import { recordAssignment } from '@/lib/record-assignment';

interface LinkedInLead {
  id: string;
  place_id: string;
  lead_name: string | null;
  title: string | null;
  email: string | null;
  email_status: string | null;
  phone: string | null;
  linkedin_url: string | null;
  /** Company website, crawled from the company's own site. */
  website: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Null means nobody owns this contact yet, which is the queue an admin hands out. */
  assigned_to: string | null;
}

const SOURCE_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'All Sources' },
  { value: 'linkedin_owner_search', label: 'LinkedIn Owner Search' },
  { value: 'apollo_enrichment', label: 'Apollo Enrichment' },
];

/** Rows read per page. The list is read a page at a time rather than scrolled endlessly. */
const PAGE_SIZE = 100;

export default function LinkedinLeadsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  const [loadingRole, setLoadingRole] = useState(true);
  const [leads, setLeads] = useState<LinkedInLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  // The search term the query actually runs on. Search is a database filter now, so one
  // page of rows is matched against the whole table instead of only what is loaded.
  const [searchDebounce, setSearchDebounce] = useState('');
  const [emailFilter, setEmailFilter] = useState<'all' | 'verified' | 'not_found'>('all');
  const [assignedFilter, setAssignedFilter] = useState<'all' | 'assigned' | 'unassigned'>('all');
  const [copiedValue, setCopiedValue] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [profiles, setProfiles] = useState<{ id: string; full_name: string | null; email: string | null; role: string }[]>([]);
  const [assignQuantity, setAssignQuantity] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const checkRole = async () => {
      if (!user?.id) {
        setLoadingRole(false);
        return;
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      setIsAdmin(profile?.role === 'admin');
      setLoadingRole(false);
    };
    checkRole();
  }, [user]);

  /*
   * One page of contacts, read straight from the database.
   *
   * The page number is an argument rather than read from state, so the effect below is the
   * only thing that starts a request: nothing here calls itself, which is what keeps a
   * paged list from looping.
   */
  const fetchLeads = useCallback(async (pageToLoad: number) => {
    setLoading(true);

    try {
      let query = supabase
        .from('linkedin_leads')
        .select('*', { count: 'exact' })
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      // A member sees a contact when it was assigned to them, or when it belongs to
      // a business they were assigned. Assignment used to work only through the
      // business, so a contact list imported without its companies was invisible to
      // whoever it was given to.
      if (!isAdmin && user?.id) {
        const { data: assignedLeads, error: assignError } = await supabase
          .from('leads')
          .select('place_id')
          .eq('assigned_to', user.id)
          .not('place_id', 'is', null)
          .neq('place_id', '');

        if (assignError) console.error('Error fetching assigned place_ids:', assignError);

        const placeIds = (assignedLeads || []).map(l => l.place_id).filter(Boolean) as string[];
        const orParts = [`assigned_to.eq.${user.id}`];
        if (placeIds.length > 0) orParts.push(`place_id.in.(${placeIds.join(',')})`);

        query = query.or(orParts.join(','));
      }

      if (sourceFilter !== 'all') {
        query = query.eq('source', sourceFilter);
      }

      if (emailFilter === 'verified') {
        query = query.not('email', 'is', null).neq('email', '');
      } else if (emailFilter === 'not_found') {
        query = query.or('email.is.null,email.eq.');
      }

      if (assignedFilter === 'assigned') {
        query = query.not('assigned_to', 'is', null);
      } else if (assignedFilter === 'unassigned') {
        query = query.is('assigned_to', null);
      }

      /*
       * The search term is a database filter, not a filter over the loaded rows: with the
       * list paged, filtering in the browser would search the 100 contacts on screen and
       * call every other contact a miss.
       */
      const q = searchDebounce.trim();
      if (q) {
        // Commas and parentheses separate the OR terms, so they cannot be searched for.
        const safe = q.replace(/[%,()]/g, '');
        if (safe) {
          query = query.or(
            `lead_name.ilike.*${safe}*,email.ilike.*${safe}*,phone.ilike.*${safe}*,title.ilike.*${safe}*,linkedin_url.ilike.*${safe}*,source.ilike.*${safe}*`
          );
        }
      }

      const from = (pageToLoad - 1) * PAGE_SIZE;
      const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);

      if (error) {
        console.error('Error fetching linkedin leads:', error);
        return;
      }

      const rows = (data ?? []) as LinkedInLead[];
      const nextTotal = count ?? 0;

      /*
       * Archiving the last rows of the final page leaves the stored page past the end of
       * the result set. Setting the page is enough: the effect below owns the request and
       * fetches the clamped page for us.
       */
      const lastPage = Math.max(1, Math.ceil(nextTotal / PAGE_SIZE));
      if (rows.length === 0 && pageToLoad > lastPage) {
        setPage(lastPage);
        return;
      }

      setTotal(nextTotal);
      setLeads(rows);
    } finally {
      setLoading(false);
    }
  }, [sourceFilter, emailFilter, assignedFilter, searchDebounce, isAdmin, user]);

  // Typing in the search box: the query runs on the settled term.
  useEffect(() => {
    const timer = setTimeout(() => setSearchDebounce(searchQuery), 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // The single request driver: the page in state, with the current filters.
  useEffect(() => {
    if (loadingRole) return;
    fetchLeads(page);
  }, [page, loadingRole, fetchLeads]);

  const bulk = useBulkSelection<LinkedInLead>(leads);
  const { selectedIds, toggleItem, selectAllMatching, deselectAll, isSelected } = bulk;

  // Selecting every lead rather than just the rows already rendered. The list is read a
  // page at a time, so "select all" has to go back to the database or it silently covers
  // only the page on screen.
  const [selectAllMode, setSelectAllMode] = useState(false);

  const fetchAllMatchingIds = async (): Promise<string[]> => {
    let query = supabase
      .from('linkedin_leads')
      .select('id')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1000);

    // Members see only what is theirs, by the same rule the list uses: assigned to
    // them directly, or belonging to a business assigned to them.
    if (!isAdmin && user?.id) {
      const { data: assigned } = await supabase
        .from('leads')
        .select('place_id')
        .eq('assigned_to', user.id)
        .not('place_id', 'is', null)
        .neq('place_id', '');
      const placeIds = (assigned || []).map((l: { place_id: string }) => l.place_id).filter(Boolean);
      const orParts = [`assigned_to.eq.${user.id}`];
      if (placeIds.length > 0) orParts.push(`place_id.in.(${placeIds.join(',')})`);
      query = query.or(orParts.join(','));
    }

    if (sourceFilter !== 'all') {
      query = query.eq('source', sourceFilter);
    }
    if (emailFilter === 'verified') {
      query = query.not('email', 'is', null).neq('email', '');
    } else if (emailFilter === 'not_found') {
      query = query.or('email.is.null,email.eq.');
    }

    /* Unassigned is the pool an admin assigns from, so it is its own filter
     * rather than something you have to spot row by row. */
    if (assignedFilter === 'assigned') {
      query = query.not('assigned_to', 'is', null);
    } else if (assignedFilter === 'unassigned') {
      query = query.is('assigned_to', null);
    }

    // The same search the list runs, so "select all" covers the results the filters
    // describe rather than a wider set the user never saw.
    const safe = searchDebounce.trim().replace(/[%,()]/g, '');
    if (safe) {
      query = query.or(
        `lead_name.ilike.*${safe}*,email.ilike.*${safe}*,phone.ilike.*${safe}*,title.ilike.*${safe}*,linkedin_url.ilike.*${safe}*,source.ilike.*${safe}*`
      );
    }

    const { data, error } = await query;
    if (error) {
      console.error('Failed to load all matching ids:', error);
      return [];
    }
    return (data ?? []).map((row: { id: string }) => row.id);
  };

  const toggleSelectAllLeads = async () => {
    if (selectAllMode) {
      setSelectAllMode(false);
      deselectAll();
      return;
    }

    // Search is part of the query now, so "select all" covers exactly the results the
    // filters describe, wherever they sit in the table.
    const ids = await fetchAllMatchingIds();

    if (ids.length > 0) {
      selectAllMatching(ids);
      setSelectAllMode(true);
    }
  };

  /*
   * A different filter, search term or page is a different set of rows, so the list goes
   * back to page 1 and any selection from the previous set is dropped rather than left
   * invisible but still counted.
   */
  useEffect(() => {
    setPage(1);
    setSelectAllMode(false);
    deselectAll();
  }, [searchDebounce, sourceFilter, emailFilter, assignedFilter, isAdmin, deselectAll]);

  const copyToClipboard = (value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedValue(value);
    setTimeout(() => setCopiedValue(null), 2000);
  };

  const archiveLead = async (id: string) => {
    if (!confirm('Archive this lead? It will move to Deleted Leads.')) return;
    const { error } = await supabase
      .from('linkedin_leads')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);
    if (error) {
      alert('Failed to archive: ' + error.message);
      return;
    }
    await supabase.from('lead_activities').insert({
      lead_id: id,
      profile_id: user?.id || null,
      activity_type: 'other',
      content: 'Lead archived',
      lead_table: 'linkedin_leads',
    });
    setLeads((prev) => prev.filter((l) => l.id !== id));
  };

  const bulkArchive = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Archive ${selectedIds.size} selected lead(s)?`)) return;
    const ids = Array.from(selectedIds);

    // Chunk the update: a Supabase query string caps out around 8KB, so sending
    // every id in one IN (...) would silently fail once a selection grows.
    const CHUNK = 200;
    let firstError: string | null = null;

    for (let i = 0; i < ids.length; i += CHUNK) {
      const batch = ids.slice(i, i + CHUNK);
      const { error } = await supabase
        .from('linkedin_leads')
        .update({ deleted_at: new Date().toISOString() })
        .in('id', batch);
      if (error && !firstError) firstError = error.message;

      await Promise.all(batch.map((id) => supabase.from('lead_activities').insert({
        lead_id: id,
        profile_id: user?.id || null,
        activity_type: 'other',
        content: 'Lead archived',
        lead_table: 'linkedin_leads',
      })));
    }

    if (firstError) { alert('Failed: ' + firstError); return; }
    setLeads((prev) => prev.filter((l) => !selectedIds.has(l.id)));
    deselectAll();
    setSelectAllMode(false);
  };

  const openAssign = async () => {
    if (selectedIds.size === 0) return;
    const { data } = await supabase.from('profiles').select('id, full_name, email, role');
    setProfiles(data ?? []);
    setAssigning(true);
  };

  const assignTo = async (userId: string) => {
    if (selectedIds.size === 0) return;
    setSubmitting(true);
    const ids = Array.from(selectedIds);
    const quantity = assignQuantity ? parseInt(assignQuantity, 10) : undefined;
    const idsToAssign = quantity && quantity > 0 && quantity < ids.length ? ids.slice(0, quantity) : ids;

    // Chunked for the same reason as bulkArchive: one IN (...) with every id
    // overflows the query string once a "select all" selection is used.
    let firstError: string | null = null;

    // History has to be written per lead because it carries the previous
    // assignee, which differs from row to row.
    for (const id of idsToAssign) {
      const { error } = await recordAssignment({
        leadId: id,
        leadTable: 'linkedin_leads',
        assignedTo: userId,
        assignedBy: user?.id || null,
        notes: assignNotes || null,
      });
      if (error && !firstError) firstError = error.message;

      await supabase.from('lead_activities').insert({
        lead_id: id,
        profile_id: userId,
        activity_type: 'other',
        content: `Assigned to ${profiles.find(p => p.id === userId)?.full_name || profiles.find(p => p.id === userId)?.email || 'member'}${assignNotes ? `: ${assignNotes}` : ''}`,
        lead_table: 'linkedin_leads',
      });
    }

    setSubmitting(false);
    if (firstError) { alert('Failed to assign: ' + firstError); return; }
    setAssigning(false);
    setAssignQuantity('');
    setAssignNotes('');
    deselectAll();
    setSelectAllMode(false);
  };

  const EmailIcon = ({ status }: { status: string | null }) => {
    if (status === 'verified') {
      return <Mail className="w-4 h-4 text-lime" />;
    }
    return <Mail className="w-4 h-4 text-muted" />;
  };

  if (loadingRole || (loading && leads.length === 0)) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="flex items-center gap-3 text-muted">
          <Spinner size="md" />
          <span>Loading LinkedIn leads...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl">
      {/* Header */}
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <div className="eyebrow">outreach / contacts</div>
          <h1 className="text-[24px] font-bold text-foreground mt-1">linkedin leads</h1>
          <p className="text-[11.5px] text-ink-2 mt-1">
            enriched contacts with profiles, emails and titles
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {!isAdmin && (
            <span className="text-[10px] tracking-[0.14em] uppercase text-amber bg-amber/10 border border-amber/30 rounded-[3px] px-2 py-1">
              member view
            </span>
          )}
          <Link
            href="/dashboard/deleted-leads?filter=linkedin"
            className="text-[11.5px] text-ink-2 hover:text-primary transition-colors"
          >
            deleted leads
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="panel px-4 py-3 mb-5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-ink-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="search contacts..."
              className="field pl-9"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="field sm:w-[150px]"
          >
            {SOURCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-secondary">
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={emailFilter}
            onChange={(e) => setEmailFilter(e.target.value as typeof emailFilter)}
            className="field sm:w-[140px]"
          >
            <option value="all" className="bg-secondary">All Emails</option>
            <option value="verified" className="bg-secondary">Has Email</option>
            <option value="not_found" className="bg-secondary">No Email</option>
          </select>

          <select
            value={assignedFilter}
            onChange={(e) => setAssignedFilter(e.target.value as typeof assignedFilter)}
            className="field sm:w-[160px] [&>option]:bg-secondary [&>option]:text-foreground"
          >
            <option value="all">All Assignment</option>
            <option value="unassigned">Unassigned</option>
            <option value="assigned">Assigned</option>
          </select>
        </div>
      </div>

      {/* Results summary */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-[11px] text-ink-3">
          <span className="text-foreground">{total}</span> lead{total !== 1 ? 's' : ''} found
          {total > PAGE_SIZE ? `, page ${page} of ${Math.ceil(total / PAGE_SIZE)}` : ''}
        </p>
      </div>

      {/* Bulk selection toolbar */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-10">
          <div className="flex items-center gap-3 panel px-4 py-2.5">
            <span className="text-[11.5px] text-ink-2">
              <span className="font-bold text-primary">{selectedIds.size}</span> selected
            </span>
            <div className="w-px h-5 bg-border" />
            <button
              onClick={openAssign}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold text-primary-foreground bg-primary hover:brightness-110 rounded-[3px] transition"
            >
              assign
            </button>
            <button
              onClick={bulkArchive}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-red hover:bg-red/10 rounded-[3px] transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              archive
            </button>
            <button
              onClick={() => deselectAll()}
              className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-ink-2 hover:text-foreground hover:bg-card rounded-[3px] transition"
            >
              clear
            </button>
          </div>
        </div>
      )}

      {/* Assign Modal */}
      {assigning && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="panel p-6 w-full max-w-md">
            <div className="eyebrow mb-1">bulk assign</div>
            <h3 className="text-[15px] font-bold text-foreground mb-4">
              assign {selectedIds.size} lead{selectedIds.size !== 1 ? 's' : ''}
            </h3>
            <div className="space-y-2 max-h-[40vh] overflow-y-auto">
              {profiles.map((profile) => (
                <button
                  key={profile.id}
                  onClick={() => assignTo(profile.id)}
                  disabled={submitting}
                  className="w-full flex items-center gap-3 p-3 text-left bg-card border border-border hover:border-primary/40 hover:bg-[var(--panel-3)] rounded-[3px] transition disabled:opacity-50"
                >
                  <div className="w-7 h-7 rounded-[3px] bg-primary/15 flex items-center justify-center text-[11px] font-bold text-primary shrink-0">
                    {profile.full_name?.charAt(0) || profile.email?.charAt(0) || '?'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] text-foreground truncate">
                      {profile.full_name || profile.email}
                    </p>
                    <p className="text-[11px] text-ink-2 capitalize">{profile.role}</p>
                  </div>
                </button>
              ))}
            </div>
            <div className="mt-4">
              <label className="eyebrow block mb-1.5">
                how many? (empty = all)
              </label>
              <input
                type="number"
                value={assignQuantity}
                onChange={(e) => setAssignQuantity(e.target.value)}
                placeholder="e.g. 50"
                min="1"
                max={selectedIds.size}
                className="field"
              />
            </div>

            <div className="mt-4">
              <label className="eyebrow block mb-1.5">
                notes (optional)
              </label>
              <textarea
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="add a note about this assignment..."
                rows={2}
                className="field resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 mt-6">
              <button
                onClick={() => setAssigning(false)}
                disabled={submitting}
                className="px-4 py-2 text-[11.5px] text-ink-2 hover:text-foreground hover:bg-card rounded-[3px] transition"
              >
                cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leads list */}
      {leads.length === 0 && !loading ? (
        <div className="text-center py-12">
          <Users className="w-8 h-8 text-muted mx-auto mb-3" />
          <p className="text-muted">No leads found</p>
          <p className="text-[11px] text-ink-2 mt-1">
            Upload a JSON file with enrichment data to populate this page.
          </p>
        </div>
      ) : (
        <div className="panel">
          {leads.length > 0 && (
            <div className="flex items-center justify-between gap-3 px-4 py-2 bg-card border-b border-border">
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={selectAllMode}
                  onChange={() => toggleSelectAllLeads()}
                  className="w-3.5 h-3.5 accent-primary cursor-pointer"
                />
                <span className="text-[11.5px] text-ink-2">select all on page</span>
                <span className="text-[11px] text-ink-2">
                  ({leads.length}{selectAllMode ? `, ${selectedIds.size} selected` : ''})
                </span>
              </label>
              {selectedIds.size > 0 && (
                <button
                  onClick={() => { setSelectAllMode(false); deselectAll(); }}
                  className="text-[11px] text-ink-3 hover:text-foreground transition"
                >
                  clear selection
                </button>
              )}
            </div>
          )}
          {leads.map((lead) => {
            return (
              <div
                key={lead.id}
                className="list-row group"
              >
                <div className="flex items-start justify-between gap-4">
                  <input
                    type="checkbox"
                    checked={isSelected(lead.id)}
                    onChange={() => toggleItem(lead.id)}
                    className="accent-primary mt-1 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2.5 mb-1.5 flex-wrap">
                      <h3 className="font-bold text-foreground text-[13px] truncate">
                        <Link href={`/dashboard/linkedin-leads/${lead.id}`} className="hover:text-primary transition-colors">
                          {lead.lead_name || 'Untitled Contact'}
                        </Link>
                      </h3>
                      {lead.source && (
                        <span className={`text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border ${
                          lead.source === 'apollo_enrichment'
                            ? 'bg-violet/20 text-violet border-violet/30'
                            : 'bg-cyan/20 text-cyan border-cyan/30'
                        }`}>
                          {lead.source === 'apollo_enrichment' ? 'apollo' : 'linkedin'}
                        </span>
                      )}
                      {!lead.assigned_to && (
                        <span className="text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border bg-amber/15 text-amber border-amber/30">
                          unassigned
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] mb-1.5">
                      {lead.title && (
                        <span className="text-ink-3">
                          {lead.title}
                        </span>
                      )}
                      {lead.email && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(lead.email!)}
                          className="text-ink-2 hover:text-primary transition-colors flex items-center gap-1 group/inline"
                        >
                          {lead.email}
                          {copiedValue === lead.email && (
                            <svg className="w-3 h-3 text-lime" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </button>
                      )}
                      {!lead.email && (
                        <span className="text-ink-3">no email</span>
                      )}
                      {lead.phone ? (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(lead.phone!)}
                          className="text-ink-2 hover:text-primary transition-colors flex items-center gap-1"
                          title="Click to copy phone"
                        >
                          <Phone className="w-3 h-3" />
                          {lead.phone}
                          {copiedValue === lead.phone && (
                            <svg className="w-3 h-3 text-lime" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </button>
                      ) : (
                        <span className="text-ink-3">no phone</span>
                      )}
                    </div>

                    {lead.linkedin_url && (
                      <div className="flex items-center gap-1 text-[11px] text-ink-2">
                        <ExternalLink className="w-3 h-3" />
                        <a
                          href={lead.linkedin_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-primary transition-colors truncate"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {lead.linkedin_url.replace('https://www.', '').replace('https://', '')}
                        </a>
                      </div>
                    )}

                    {lead.website && (
                      <div className="flex items-center gap-1 text-[11px] text-ink-2 mt-1">
                        <Globe className="w-3 h-3" />
                        <a
                          href={lead.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-primary transition-colors truncate"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {lead.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                        </a>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => archiveLead(lead.id)}
                    className="text-ink-3 hover:text-red transition-colors p-1"
                    title="Archive lead"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Paging. A page change clears the selection, so a bulk action can only ever cover
          rows that are on screen. */}
      {!loading && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          itemLabel="contacts"
          onPageChange={(next) => {
            setSelectAllMode(false);
            deselectAll();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            setPage(next);
          }}
        />
      )}
    </div>
  );
}
