import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { REMOVAL_REASONS } from '@/lib/lead-removal';

interface RemoveLeadDialogProps {
  leadTitle: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (reason: string, note: string) => void;
}

/**
 * The caller's "this lead is wrong" dialog. A reason is mandatory because the
 * whole point of the archive is telling the admin what was wrong with the lead,
 * not only that the caller got rid of it.
 *
 * The parent mounts this only while it is open, so the state starts empty for
 * every lead instead of an effect having to clear the previous lead's answer.
 */
export default function RemoveLeadDialog({
  leadTitle,
  busy,
  error,
  onCancel,
  onConfirm,
}: RemoveLeadDialogProps) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  const fieldClass =
    'w-full bg-card border border-border rounded-[3px] px-3 py-2 text-[12px] text-foreground placeholder:text-ink-3 focus:outline-none focus:border-primary transition-colors';

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-secondary border border-[var(--line-2)] rounded-[3px] p-6 w-full max-w-md">
        <div className="eyebrow mb-1">remove lead</div>
        <h3 className="text-[15px] font-bold text-foreground">
          {leadTitle || 'This lead'} is not relevant
        </h3>
        <p className="text-[11.5px] text-ink-2 mt-1.5 mb-4">
          It leaves your queue and lands in deleted leads, where the admin sees the reason.
        </p>

        <label className="eyebrow block mb-1.5">why is it wrong?</label>
        <div className="space-y-1.5">
          {REMOVAL_REASONS.map((option) => (
            <label
              key={option}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-[3px] border cursor-pointer transition-colors ${
                reason === option
                  ? 'border-red/50 bg-red/10 text-foreground'
                  : 'border-border bg-card text-ink-2 hover:border-[var(--line-2)]'
              }`}
            >
              <input
                type="radio"
                name="removal-reason"
                value={option}
                checked={reason === option}
                onChange={() => setReason(option)}
                disabled={busy}
                className="accent-red"
              />
              <span className="text-[12px]">{option}</span>
            </label>
          ))}
        </div>

        <div className="mt-4">
          <label className="eyebrow block mb-1.5">note (optional)</label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="anything else the admin should know"
            rows={2}
            maxLength={500}
            disabled={busy}
            className={`${fieldClass} resize-none`}
          />
        </div>

        {error && (
          <p className="mt-3 text-[11.5px] text-red">{error}</p>
        )}

        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-[11.5px] text-ink-2 hover:text-foreground hover:bg-card rounded-[3px] transition disabled:opacity-50"
          >
            cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason, note)}
            disabled={busy || !reason}
            className="flex items-center gap-1.5 px-4 py-2 text-[11.5px] font-bold text-red bg-red/10 border border-red/40 hover:bg-red/20 rounded-[3px] transition disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {busy ? 'removing...' : 'remove lead'}
          </button>
        </div>
      </div>
    </div>
  );
}
