'use client';

import { useState } from 'react';
import { UserPlus, X, Trash2 } from 'lucide-react';
import { Profile } from '@/lib/types';

interface BulkActionsProps {
  selectedCount: number;
  selectedIds: string[];
  onAssign: (userId: string, notes: string, quantity?: number) => Promise<void>;
  onClear: () => void;
  onArchive: () => Promise<void>;
  profiles: Profile[];
}

export default function BulkActions({
  selectedCount,
  selectedIds,
  onAssign,
  onClear,
  onArchive,
  profiles,
}: BulkActionsProps) {
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignNotes, setAssignNotes] = useState('');
  const [assignQuantity, setAssignQuantity] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleAssign = async (userId: string) => {
    if (!userId) return;
    setSubmitting(true);
    const quantity = assignQuantity ? parseInt(assignQuantity, 10) : undefined;
    await onAssign(userId, assignNotes, quantity);
    setSubmitting(false);
    setShowAssignModal(false);
    setAssignNotes('');
    setAssignQuantity('');
  };

  if (selectedCount === 0) return null;

  const fieldClass =
    'w-full bg-card border border-border rounded-[3px] px-3 py-2 text-[12px] text-foreground placeholder:text-ink-3 focus:outline-none focus:border-primary transition-colors';

  return (
    <>
      {/* Bulk action toolbar */}
      <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-10">
        <div className="flex items-center gap-3 bg-secondary border border-[var(--line-2)] rounded-[3px] px-4 py-2.5">
          <span className="text-[11.5px] text-ink-2">
            <span className="font-bold text-primary">{selectedCount}</span> selected
          </span>

          <div className="w-px h-5 bg-border" />

          <button
            onClick={() => setShowAssignModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold text-primary-foreground bg-primary hover:brightness-110 rounded-[3px] transition"
          >
            <UserPlus className="w-3.5 h-3.5" />
            assign
          </button>

          <button
            onClick={onArchive}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-red hover:bg-red/10 rounded-[3px] transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            archive
          </button>

          <button
            onClick={onClear}
            className="flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] text-ink-2 hover:text-foreground hover:bg-card rounded-[3px] transition"
          >
            <X className="w-3.5 h-3.5" />
            clear
          </button>
        </div>
      </div>

      {/* Assign Modal */}
      {showAssignModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-secondary border border-[var(--line-2)] rounded-[3px] p-6 w-full max-w-md">
            <div className="eyebrow mb-1">bulk assign</div>
            <h3 className="text-[15px] font-bold text-foreground mb-4">
              assign {selectedCount} lead{selectedCount !== 1 ? 's' : ''}
            </h3>

            <div className="space-y-2 max-h-[40vh] overflow-y-auto">
              {profiles.map((profile) => (
                <button
                  key={profile.id}
                  onClick={() => handleAssign(profile.id)}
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
              <label className="eyebrow block mb-1.5">how many? (empty = all)</label>
              <input
                type="number"
                value={assignQuantity}
                onChange={(e) => setAssignQuantity(e.target.value)}
                placeholder="e.g. 50"
                min="1"
                max={selectedCount}
                className={fieldClass}
              />
            </div>

            <div className="mt-4">
              <label className="eyebrow block mb-1.5">notes (optional)</label>
              <textarea
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="add a note about this assignment..."
                rows={2}
                className={`${fieldClass} resize-none`}
              />
            </div>

            <div className="flex items-center justify-end gap-3 mt-6">
              <button
                onClick={() => setShowAssignModal(false)}
                disabled={submitting}
                className="px-4 py-2 text-[11.5px] text-ink-2 hover:text-foreground hover:bg-card rounded-[3px] transition"
              >
                cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
