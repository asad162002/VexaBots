'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/auth-fetch';
import { useAuth } from '@/lib/auth-context';
import Link from 'next/link';
import { Trash2, RotateCcw, Users, Search } from 'lucide-react';
import Spinner from '@/components/ui/spinner';

// A deleted lead can come from two different tables: the main `leads` table
// (Google Maps, manual, CSV) and `linkedin_leads` (enriched contacts). Archiving
// on one page writes only to its own table, so this screen reads both and
// labels each row with where it came from.
type SourceFilter = 'all' | 'google_maps' | 'linkedin';

interface DeletedLead {
  id: string;
  /** Table the row lives in, which decides how restore and delete behave. */
  lead_table: 'leads' | 'linkedin_leads';
  title: string | null;
  subtitle: string | null;
  email: string | null;
  deleted_at: string | null;
  created_at: string;
  /** Set when a caller removed the lead as not relevant. */
  removed_by: string | null;
  deleted_reason: string | null;
}

export default function DeletedLeadsPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-[300px]"><Spinner size="md" /></div>}>
      <DeletedLeadsInner />
    </Suspense>
  );
}

function DeletedLeadsInner() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  // The LinkedIn page links here with ?filter=linkedin, so the view opens
  // already scoped to that source instead of everything.
  const requestedFilter = searchParams.get('filter');
  const initialFilter: SourceFilter =
    requestedFilter === 'linkedin' || requestedFilter === 'google_maps'
      ? requestedFilter
      : 'all';

  const [loading, setLoading] = useState(true);
  const [leads, setLeads] = useState<DeletedLead[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(initialFilter);
  const [searchQuery, setSearchQuery] = useState('');

  // Selection keys combine table + id, because a lead and a LinkedIn contact can
  // share an id-looking value and must never be treated as the same row.
  const keyFor = (row: Pick<DeletedLead, 'lead_table' | 'id'>) => `${row.lead_table}:${row.id}`;

  const fetchDeleted = useCallback(async () => {
    setLoading(true);

    // Three independent reads: the two archive tables plus the profiles used to
    // name whoever removed a lead.
    const [mapsRes, linkedInRes, profilesRes] = await Promise.all([
      supabase
        .from('leads')
        .select('id, title, city, deleted_at, created_at, deleted_by, deleted_reason')
        .not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false }),
      supabase
        .from('linkedin_leads')
        .select('id, lead_name, title, email, deleted_at, created_at, deleted_by, deleted_reason')
        .not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false }),
      supabase.from('profiles').select('id, full_name, email'),
    ]);

    if (mapsRes.error) console.error(mapsRes.error);
    if (linkedInRes.error) console.error(linkedInRes.error);
    if (profilesRes.error) console.error(profilesRes.error);

    const nameById: Record<string, string> = {};
    for (const p of (profilesRes.data ?? []) as Array<{ id: string; full_name: string | null; email: string | null }>) {
      nameById[p.id] = p.full_name || p.email || 'team member';
    }

    const mapsRows: DeletedLead[] = (mapsRes.data ?? []).map((row: {
      id: string;
      title: string | null;
      city: string | null;
      deleted_at: string | null;
      created_at: string;
      deleted_by: string | null;
      deleted_reason: string | null;
    }) => ({
      id: row.id,
      lead_table: 'leads',
      title: row.title || 'Untitled Lead',
      subtitle: row.city || null,
      email: null,
      deleted_at: row.deleted_at,
      created_at: row.created_at,
      removed_by: row.deleted_by ? nameById[row.deleted_by] ?? 'a team member' : null,
      deleted_reason: row.deleted_reason,
    }));

    const linkedInRows: DeletedLead[] = (linkedInRes.data ?? []).map((row: {
      id: string;
      lead_name: string | null;
      title: string | null;
      email: string | null;
      deleted_at: string | null;
      created_at: string;
      deleted_by: string | null;
      deleted_reason: string | null;
    }) => ({
      id: row.id,
      lead_table: 'linkedin_leads',
      title: row.lead_name || 'Untitled Contact',
      subtitle: row.title || null,
      email: row.email || null,
      deleted_at: row.deleted_at,
      created_at: row.created_at,
      removed_by: row.deleted_by ? nameById[row.deleted_by] ?? 'a team member' : null,
      deleted_reason: row.deleted_reason,
    }));

    setLeads([...mapsRows, ...linkedInRows]);
    setLoading(false);
  }, []);

  useEffect(() => { fetchDeleted(); }, [fetchDeleted]);

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const filtered = leads.filter((lead) => {
    if (sourceFilter === 'google_maps' && lead.lead_table !== 'leads') return false;
    if (sourceFilter === 'linkedin' && lead.lead_table !== 'linkedin_leads') return false;

    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      lead.title?.toLowerCase().includes(q) ||
      lead.subtitle?.toLowerCase().includes(q) ||
      lead.email?.toLowerCase().includes(q)
    );
  });

  const allSelected = filtered.length > 0 && filtered.every((l) => selected.has(keyFor(l)));
  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(filtered.map(keyFor)));
  };

  const logActivity = async (rows: DeletedLead[], content: string) => {
    // profile_id is NOT NULL on lead_activities and has a FK to auth.users.
    // Passing null made every one of these inserts fail silently, so restores
    // and permanent deletes never appeared in the activity feed.
    if (!user?.id) return;

    await Promise.all(rows.map((row) => supabase.from('lead_activities').insert({
      lead_id: row.id,
      profile_id: user.id,
      activity_type: 'other',
      content,
      lead_table: row.lead_table,
    })));
  };

  const splitSelection = (): DeletedLead[] =>
    leads.filter((row) => selected.has(keyFor(row)));

  const applyToEachTable = async <T,>(
    rows: DeletedLead[],
    fn: (table: DeletedLead['lead_table'], ids: string[]) => Promise<{ error: { message: string } | null }>,
  ): Promise<string | null> => {
    const byTable = new Map<DeletedLead['lead_table'], string[]>();
    for (const row of rows) {
      const list = byTable.get(row.lead_table) ?? [];
      list.push(row.id);
      byTable.set(row.lead_table, list);
    }

    let firstError: string | null = null;
    for (const [table, ids] of byTable) {
      // Chunk so a large selection cannot overflow the query string.
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await fn(table, ids.slice(i, i + 200));
        if (error && !firstError) firstError = error.message;
      }
    }
    return firstError;
  };

  const bulkRestore = async () => {
    if (selected.size === 0) return;
    if (!confirm(`Restore ${selected.size} lead(s)?`)) return;
    setBusy(true);
    const rows = splitSelection();

    const error = await applyToEachTable(rows, async (table, ids) => {
      const target = table === 'linkedin_leads'
        ? supabase.from('linkedin_leads')
        : supabase.from('leads');
      return await target
        .update({ deleted_at: null, deleted_by: null, deleted_reason: null })
        .in('id', ids);
    });

    setBusy(false);
    if (error) { alert('Failed: ' + error); return; }
    await logActivity(rows, 'Lead restored');
    setSelected(new Set());
    await fetchDeleted();
  };

  const bulkDelete = async () => {
    if (selected.size === 0) return;
    if (!confirm(`Permanently delete ${selected.size} lead(s)? Cannot be undone.`)) return;
    setBusy(true);
    const rows = splitSelection();

    // Main-table leads go through the graph-delete route (call logs, activities,
    // assignment history). LinkedIn contacts are a single-table delete because
    // they have no child rows beyond their own activities.
    const mapsIds = rows.filter((r) => r.lead_table === 'leads').map((r) => r.id);
    let error: string | null = null;

    if (mapsIds.length > 0) {
      const res = await authFetch('/api/leads/permanent-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadIds: mapsIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) error = data.error || 'Could not delete leads.';
    }

    if (!error) {
      const chunkError = await applyToEachTable(
        rows.filter((r) => r.lead_table === 'linkedin_leads'),
        async (_table, ids) => await supabase.from('linkedin_leads').delete().in('id', ids),
      );
      if (chunkError) error = chunkError;
    }

    setBusy(false);
    if (error) { alert('Failed: ' + error); return; }
    await logActivity(rows, 'Lead permanently deleted');
    setSelected(new Set());
    await fetchDeleted();
  };

  const restore = async (row: DeletedLead) => {
    const target = row.lead_table === 'linkedin_leads'
      ? supabase.from('linkedin_leads')
      : supabase.from('leads');
    const { error } = await target
      .update({ deleted_at: null, deleted_by: null, deleted_reason: null })
      .eq('id', row.id);
    if (error) { alert('Failed: ' + error.message); return; }
    await logActivity([row], 'Lead restored');
    await fetchDeleted();
  };

  const permanentDelete = async (row: DeletedLead) => {
    if (!confirm('Permanently delete? Cannot be undone.')) return;

    if (row.lead_table === 'linkedin_leads') {
      const { error } = await supabase.from('linkedin_leads').delete().eq('id', row.id);
      if (error) { alert('Failed: ' + error.message); return; }
      await logActivity([row], 'Lead permanently deleted');
      await fetchDeleted();
      return;
    }

    const res = await authFetch('/api/leads/permanent-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ leadIds: [row.id] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { alert('Failed: ' + (data.error || 'Could not delete')); return; }
    await logActivity([row], 'Lead permanently deleted');
    await fetchDeleted();
  };

  const counts = {
    maps: leads.filter((l) => l.lead_table === 'leads').length,
    linkedIn: leads.filter((l) => l.lead_table === 'linkedin_leads').length,
  };

  if (loading) return <div className="flex items-center justify-center min-h-[300px]"><Spinner size="md" /></div>;

  return (
    <div className="max-w-5xl">
      <div className="mb-5 flex items-end justify-between gap-4">
        <div>
          <div className="eyebrow">outreach / archive</div>
          <h1 className="text-[24px] font-bold text-foreground mt-1">deleted leads</h1>
          <p className="text-[11.5px] text-ink-2 mt-1">
            archived google maps and linkedin leads, restore or delete for good
          </p>
        </div>
        <Link
          href="/dashboard"
          className="text-[11.5px] text-ink-2 hover:text-primary transition-colors shrink-0"
        >
          back to leads
        </Link>
      </div>

      {/* Filters */}
      <div className="panel px-4 py-3 mb-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="search name, title or email..."
              className="field pl-9"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
            className="field sm:w-[190px]"
          >
            <option value="all">All Sources ({leads.length})</option>
            <option value="google_maps">Google Maps ({counts.maps})</option>
            <option value="linkedin">LinkedIn ({counts.linkedIn})</option>
          </select>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-3 panel px-4 py-2.5 mb-4">
          <span className="text-[11.5px] text-ink-2">
            <span className="font-bold text-primary">{selected.size}</span> selected
          </span>
          <button
            onClick={bulkRestore}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-lime hover:bg-lime/10 rounded-[3px] transition disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" /> restore
          </button>
          <button
            onClick={bulkDelete}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-red hover:bg-red/10 rounded-[3px] transition disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> delete forever
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="ml-auto text-[11px] text-ink-3 hover:text-foreground transition-colors"
          >
            clear
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="panel py-12 text-center">
          <Users className="w-6 h-6 text-ink-3 mx-auto mb-3" />
          <p className="text-[12px] text-ink-3">
            {leads.length === 0 ? 'no deleted leads' : 'no leads match this filter'}
          </p>
        </div>
      ) : (
        <div className="panel">
          <label className="flex items-center gap-2.5 px-4 py-2 bg-card border-b border-border cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleAll}
              className="w-3.5 h-3.5 accent-primary"
            />
            <span className="text-[11.5px] text-ink-2">select all</span>
            <span className="text-[11px] text-ink-2">({filtered.length})</span>
          </label>
          {filtered.map((lead) => {
            const key = keyFor(lead);
            return (
              <div key={key} className="list-row flex items-center gap-4">
                <input
                  type="checkbox"
                  checked={selected.has(key)}
                  onChange={() => toggle(key)}
                  className="accent-primary shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-foreground text-[13px] truncate">{lead.title}</h3>
                    <span className={`text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border ${
                      lead.lead_table === 'linkedin_leads'
                        ? 'bg-violet/20 text-violet border-violet/30'
                        : 'bg-cyan/20 text-cyan border-cyan/30'
                    }`}>
                      {lead.lead_table === 'linkedin_leads' ? 'linkedin' : 'google maps'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11.5px] text-ink-2 mt-1">
                    {lead.subtitle && <span>{lead.subtitle}</span>}
                    {lead.email && <span>{lead.email}</span>}
                  </div>
                  {(lead.removed_by || lead.deleted_reason) && (
                    <div className="mt-1 text-[11px] text-ink-3">
                      {lead.removed_by ? `removed by ${lead.removed_by}` : 'removed'}
                      {lead.deleted_reason && (
                        <span className="text-red/90"> - {lead.deleted_reason}</span>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => restore(lead)}
                    className="text-ink-3 hover:text-lime transition-colors p-1"
                    title="Restore"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => permanentDelete(lead)}
                    className="text-ink-3 hover:text-red transition-colors p-1"
                    title="Permanent delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
