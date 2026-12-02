'use client';

import { useState } from 'react';
import { type Profile } from '@/lib/types';
import { Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { authFetch } from '@/lib/auth-fetch';

type ProfileWithPhone = Profile & { phone_number?: string | null };

/**
 * Small mono status line under a control: lime for a saved value, red for a real error.
 * Declared at module scope, not inside the row: a component created during render is a
 * new type on every pass, so React throws the subtree away and remounts it each time.
 */
function Feedback({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p className={`text-[10px] mt-1 ${message === 'saved' ? 'text-lime' : 'text-red'}`}>
      {message}
    </p>
  );
}

interface TelnyxNumber {
  id: string;
  phone_number: string;
  country?: string;
}

export interface TelnyxCredential {
  id: string;
  name: string;
  status: string;
  connectionId: string | null;
  sipUsername: string | null;
}

interface TeamMemberRowProps {
  profile: ProfileWithPhone;
  isAdmin: boolean;
  currentUserId: string | undefined;
  onRemove: (id: string, email: string) => void;
  removingId: string | null;
  telnyxNumbers: TelnyxNumber[];
  numbersLoading: boolean;
  telnyxCredentials: TelnyxCredential[];
  credentialsLoading: boolean;
  onCallerIdChange: (profileId: string, callerId: string | null) => void;
  onCredentialChange: (profileId: string, credentialId: string | null) => void;
}

/**
 * Shared column template so the row and the header above it stay aligned.
 * Collapses to a single stacked column below lg.
 */
export const TEAM_ROW_GRID =
  'grid grid-cols-1 lg:grid-cols-[minmax(200px,1.4fr)_178px_196px_92px] gap-2.5 lg:gap-4 items-center';

/** Same columns as a row, for the header strip. Desktop only. */
export const TEAM_HEAD_GRID =
  'hidden lg:grid lg:grid-cols-[minmax(200px,1.4fr)_178px_196px_92px] gap-4 items-center';

const selectClass =
  'w-full bg-[var(--panel-2)] border border-border rounded-[3px] px-2.5 py-[7px] text-[11.5px] text-foreground focus:outline-none focus:border-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed [&>option]:bg-[var(--panel-2)] [&>option]:text-foreground';

export default function TeamMemberRow({
  profile,
  isAdmin,
  currentUserId,
  onRemove,
  removingId,
  telnyxNumbers,
  numbersLoading,
  telnyxCredentials,
  credentialsLoading,
  onCallerIdChange,
  onCredentialChange,
}: TeamMemberRowProps) {
  const [savingCallerId, setSavingCallerId] = useState(false);
  const [callerIdMessage, setCallerIdMessage] = useState('');
  const [savingCredential, setSavingCredential] = useState(false);
  const [credentialMessage, setCredentialMessage] = useState('');

  const isSelf = profile.id === currentUserId;
  const isAdminRole = profile.role === 'admin';

  const saveCallerId = async (callerId: string | null) => {
    if (isSelf) return;
    setSavingCallerId(true);
    setCallerIdMessage('');
    const { error } = await supabase
      .from('profiles')
      .update({ caller_id_number: callerId || null })
      .eq('id', profile.id);
    if (error) {
      setCallerIdMessage(error.message);
    } else {
      setCallerIdMessage('saved');
      setTimeout(() => setCallerIdMessage(''), 2000);
      // Update local state so the dropdown reflects the change immediately
      onCallerIdChange(profile.id, callerId);
    }
    setSavingCallerId(false);
  };

  // The credential decides whether /api/telnyx/token will mint a WebRTC JWT at
  // all, so it is assigned here rather than written straight from the client.
  const saveCredential = async (credentialId: string | null) => {
    if (isSelf) return;
    setSavingCredential(true);
    setCredentialMessage('');

    const res = await authFetch('/api/telnyx/assign-credential', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileId: profile.id, credentialId }),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setCredentialMessage(data.error || 'Could not save the credential.');
    } else {
      setCredentialMessage('saved');
      setTimeout(() => setCredentialMessage(''), 2000);
      onCredentialChange(profile.id, credentialId);
    }

    setSavingCredential(false);
  };

  return (
    <div
      className={`${TEAM_ROW_GRID} px-4 py-3 border-b border-border transition-colors ${
        isSelf ? 'bg-card' : 'hover:bg-card'
      }`}
    >
      {/* member */}
      <div className="flex items-center gap-3 min-w-0">
        <span
          className={`w-7 h-7 grid place-items-center text-[11px] font-bold rounded-[3px] shrink-0 ${
            isAdminRole ? 'bg-violet/20 text-violet' : 'bg-[var(--panel-2)] text-ink-2 border border-border'
          }`}
        >
          {profile.email?.charAt(0).toUpperCase() ?? '?'}
        </span>
        <div className="min-w-0">
          <p className="text-[12px] text-foreground truncate" title={profile.email ?? ''}>
            {profile.email}
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <span
              className={`text-[9.5px] tracking-[0.14em] uppercase px-1.5 py-[1px] rounded-[3px] border ${
                isAdminRole
                  ? 'bg-violet/20 text-violet border-violet/30'
                  : 'bg-[var(--panel-2)] text-ink-3 border-border'
              }`}
            >
              {isAdminRole ? 'admin' : 'member'}
            </span>
            {isSelf && <span className="text-[10px] text-ink-3">you</span>}
          </div>
        </div>
      </div>

      {/* caller-ID */}
      <div className="min-w-0">
        {isAdmin && (
          <span className="eyebrow block mb-1 lg:hidden">caller-id</span>
        )}
        {isAdmin ? (
          numbersLoading ? (
            <span className="text-[11px] text-ink-3">loading...</span>
          ) : isSelf ? (
            <span className="text-[11.5px] text-ink-2">
              {profile.caller_id_number || <span className="text-ink-3">none</span>}
            </span>
          ) : (
            <>
              <select
                value={profile.caller_id_number ?? ''}
                onChange={(e) => saveCallerId(e.target.value || null)}
                disabled={savingCallerId}
                aria-label={`Caller-ID number for ${profile.email}`}
                className={selectClass}
              >
                <option value="">none</option>
                {telnyxNumbers.map((num) => (
                  <option key={num.id} value={num.phone_number}>
                    {num.phone_number}
                    {num.country ? ` (${num.country})` : ''}
                  </option>
                ))}
              </select>
              <Feedback message={callerIdMessage} />
            </>
          )
        ) : (
          <span className="text-[11.5px] text-ink-2">{profile.caller_id_number || 'none'}</span>
        )}
      </div>

      {/* Telnyx credential: without one, token minting is refused and the
          member cannot place a call at all. */}
      <div className="min-w-0">
        {isAdmin && (
          <span className="eyebrow block mb-1 lg:hidden">credential</span>
        )}
        {isAdmin ? (
          credentialsLoading ? (
            <span className="text-[11px] text-ink-3">loading...</span>
          ) : isSelf ? (
            <span className="text-[11.5px] text-ink-2">
              {telnyxCredentials.find((c) => c.id === profile.telnyx_credential_id)?.name || (
                <span className="text-ink-3">none</span>
              )}
            </span>
          ) : (
            <>
              <select
                value={profile.telnyx_credential_id ?? ''}
                onChange={(e) => saveCredential(e.target.value || null)}
                disabled={savingCredential}
                aria-label={`Telnyx credential for ${profile.email}`}
                className={selectClass}
              >
                <option value="">none (cannot call)</option>
                {telnyxCredentials.map((cred) => (
                  <option key={cred.id} value={cred.id}>
                    {cred.name}
                    {cred.status !== 'active' ? ` (${cred.status})` : ''}
                  </option>
                ))}
              </select>
              {!profile.telnyx_credential_id && telnyxCredentials.length > 0 && (
                <p className="text-[10px] mt-1 text-amber">no credential, cannot call</p>
              )}
              <Feedback message={credentialMessage} />
            </>
          )
        ) : (
          <span className="text-[11.5px] text-ink-2">
            {telnyxCredentials.find((c) => c.id === profile.telnyx_credential_id)?.name || 'none'}
          </span>
        )}
      </div>

      {/* action */}
      <div className="flex lg:justify-end">
        {isAdmin && !isSelf ? (
          <button
            onClick={() => onRemove(profile.id, profile.email || '')}
            disabled={removingId === profile.id}
            className="flex items-center gap-1.5 text-[11.5px] text-ink-2 hover:text-red transition-colors disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {removingId === profile.id ? 'removing...' : 'remove'}
          </button>
        ) : (
          <span className="text-[11px] text-ink-2 hidden lg:inline">-</span>
        )}
      </div>
    </div>
  );
}
