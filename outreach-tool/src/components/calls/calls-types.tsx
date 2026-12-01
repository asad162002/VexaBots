import { Phone, Clock, PlayCircle, ExternalLink, Users } from 'lucide-react';

export interface CallLog {
  id: string;
  lead_id: string | null;
  /** Set instead of lead_id when the call was to a contact in linkedin_leads. */
  linkedin_lead_id?: string | null;
  /** 'inbound' for a call that came in to the shared number. */
  direction?: 'inbound' | 'outbound' | null;
  caller_id: string;
  from_number: string;
  to_number: string;
  status: string;
  duration_seconds: number | null;
  recorded_url: string | null;
  recording_url: string | null;
  call_id: string | null;
  created_at: string;
}

/**
 * A row of the dialer worklist: something that can actually be called.
 *
 * Both lead tables feed it, because a call can be logged against either, and the
 * `lead_table` says which so the id is never written into the wrong column.
 */
export interface WorklistLead {
  id: string;
  lead_table: 'leads' | 'linkedin_leads';
  title: string | null;
  owner_name: string | null;
  phone: string | null;
  status: string | null;
  source: string | null;
  icp_score: number | null;
  assigned_to: string | null;
  /** Every call logged against this row, newest first. */
  call_logs: CallLog[];
  /** Newest call inside the date window on screen. Null when none is. */
  last_in_window: CallLog | null;
}

export const STATUS_COLORS: Record<string, string> = {
  answered: 'bg-green-500/20 text-green-400 border-green-500/30',
  busy: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
  no_answer: 'bg-red-500/20 text-red-400 border-red-500/30',
  voicemail: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  initiated: 'bg-background0/20 text-muted border-border/30',
  ringing: 'bg-primary/20 text-accent border-primary/30',
  disconnected: 'bg-background0/20 text-muted border-border/30',
  completed: 'bg-background0/20 text-muted border-border/30',
  default: 'bg-background0/20 text-muted border-border/30',
};

export const STATUS_LABELS: Record<string, string> = {
  answered: 'Answered',
  busy: 'Busy',
  no_answer: 'No Answer',
  voicemail: 'Voicemail',
  initiated: 'Dialing',
  ringing: 'Ringing',
  disconnected: 'Disconnected',
  completed: 'Completed',
};

export const getStatusColor = (status: string | null): string => {
  if (!status) return STATUS_COLORS.default;
  return STATUS_COLORS[status] || STATUS_COLORS.default;
};

export const getStatusLabel = (status: string | null): string => {
  if (!status) return 'Unknown';
  return STATUS_LABELS[status] || status;
};

interface CallControlsProps {
  selectedProfile: string;
  profiles: { id: string; full_name: string | null; email: string | null; caller_id_number: string | null }[];
  isAdmin: boolean;
  filterStatus: 'all' | 'called' | 'not_called';
  onCallerChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onFilterChange: (v: 'all' | 'called' | 'not_called') => void;
  searchQuery: string;
  onSearchChange: (v: string) => void;
  /** Counts for the worklist as it is currently filtered. */
  leadsCount: number;
  calledCount: number;
  pendingCount: number;
}

/**
 * The controls at the top of the page. Every one of them narrows both the worklist and
 * the call history below, so there is nothing on screen describing a different set of
 * calls than the controls say.
 */
export function CallControls({
  selectedProfile, profiles, isAdmin, filterStatus, onCallerChange, onFilterChange,
  searchQuery, onSearchChange, leadsCount, calledCount, pendingCount,
}: CallControlsProps) {
  return (
    <div className="bg-secondary border border-border rounded-xl p-4 mb-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {isAdmin && (
          <div>
            <label className="block text-xs font-medium text-muted mb-1">Caller</label>
            <select
              value={selectedProfile}
              onChange={onCallerChange}
              className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary [&>option]:bg-secondary [&>option]:text-foreground"
            >
              {/* No caller means every caller: the worklist shows everyone's leads, and the
                  history keeps inbound calls in view, which belong to no rep. */}
              <option value="">All callers</option>
              {profiles.map(p => (
                <option key={p.id} value={p.id}>
                  {p.full_name || p.email} ({p.caller_id_number})
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Filter</label>
          <select
            value={filterStatus}
            onChange={(e) => onFilterChange(e.target.value as 'all' | 'called' | 'not_called')}
            className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary [&>option]:bg-secondary [&>option]:text-foreground"
          >
            <option value="all">All Leads</option>
            <option value="called">Called</option>
            <option value="not_called">Not Called</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Search</label>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Lead name, phone..."
            className="w-full bg-card border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder-muted focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted mb-1">Stats</label>
          <div className="flex items-center gap-4 text-sm">
            <div>
              <span className="text-muted">Total</span>
              <span className="text-foreground font-bold"> {leadsCount}</span>
            </div>
            <div>
              <span className="text-muted">Called</span>
              <span className="text-green-400 font-bold"> {calledCount}</span>
            </div>
            <div>
              <span className="text-muted">Pending</span>
              <span className="text-yellow-400 font-bold"> {pendingCount}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface WorklistRowProps {
  lead: WorklistLead;
  /** True while the shared call provider is connecting or on a call. */
  dialing: boolean;
  onDial: (lead: WorklistLead) => void;
  /** The date window on screen, in words, for a row with no call inside it. */
  windowLabel: string;
}

export function CallLeadRow({ lead, dialing, onDial, windowLabel }: WorklistRowProps) {
  const lastCall = lead.last_in_window;
  const hasCalled = lastCall !== null && lastCall.status !== 'initiated';
  const isContact = lead.lead_table === 'linkedin_leads';
  const detailHref = isContact ? `/dashboard/linkedin-leads/${lead.id}` : `/dashboard/leads/${lead.id}`;

  return (
    <tr className="hover:bg-card/30">
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <div>
            <p className="text-sm font-medium text-foreground">{lead.title || 'Untitled'}</p>
            {lead.owner_name && <p className="text-xs text-muted">{lead.owner_name}</p>}
          </div>
          {isContact && (
            <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-primary/20 text-accent border border-primary/30">
              <Users className="w-2.5 h-2.5" />
              LinkedIn
            </span>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        {lead.phone ? (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Phone className="w-3 h-3 text-muted" />
            {lead.phone}
          </div>
        ) : <span className="text-xs text-muted">N/A</span>}
      </td>
      <td className="px-4 py-3">
        {hasCalled && lastCall ? (
          <span className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${getStatusColor(lastCall.status)}`}>
            {getStatusLabel(lastCall.status)}
          </span>
        ) : lastCall ? (
          <span className="text-xs text-muted">{getStatusLabel(lastCall.status)}</span>
        ) : (
          // The window is what the column describes, so a call outside it is not shown as
          // this lead's last call: that reading is what made the filters look broken.
          <span className="text-xs text-muted">No calls {windowLabel}</span>
        )}
      </td>
      <td className="px-4 py-3">
        {lastCall?.duration_seconds ? (
          <div className="flex items-center gap-1.5 text-sm text-muted">
            <Clock className="w-3 h-3 text-muted" />
            {lastCall.duration_seconds}s
          </div>
        ) : <span className="text-xs text-muted">N/A</span>}
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          {lead.phone && (
            <button
              onClick={() => onDial(lead)}
              disabled={dialing}
              className="text-accent hover:text-accent disabled:opacity-50 transition"
              title={hasCalled ? 'Call again' : 'Call now'}
            >
              <Phone className="w-4 h-4" />
            </button>
          )}
          {(lastCall?.recorded_url || lastCall?.recording_url) && (
            <a
              href={lastCall?.recorded_url || lastCall?.recording_url || ''}
              target="_blank"
              rel="noopener noreferrer"
              className="text-purple-400 hover:text-purple-300 transition"
              title="Listen to recording"
            >
              <PlayCircle className="w-4 h-4" />
            </a>
          )}
          <a
            href={detailHref}
            className="text-muted hover:text-muted transition"
            title="View lead details"
          >
            <ExternalLink className="w-4 h-4" />
          </a>
        </div>
      </td>
    </tr>
  );
}
