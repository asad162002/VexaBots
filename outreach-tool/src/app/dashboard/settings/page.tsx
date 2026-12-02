'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import Spinner from '@/components/ui/spinner';
import { Users, Shield, AlertCircle, CheckCircle, UserPlus, Copy } from 'lucide-react';
import TeamMemberRow, { TEAM_HEAD_GRID, type TelnyxCredential } from '@/components/dashboard/TeamMemberRow';

import { type Profile } from '@/lib/types';
import { authFetch } from '@/lib/auth-fetch';

interface TelnyxNumber {
  id: string;
  phone_number: string;
  country?: string;
}

export default function SettingsPage() {
  const { user, isAdmin } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [invitePassword, setInvitePassword] = useState('');
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [telnyxNumbers, setTelnyxNumbers] = useState<TelnyxNumber[]>([]);
  const [numbersLoading, setNumbersLoading] = useState(false);
  const [telnyxCredentials, setTelnyxCredentials] = useState<TelnyxCredential[]>([]);
  const [credentialsLoading, setCredentialsLoading] = useState(false);

  useEffect(() => {
    fetchProfiles();
    if (isAdmin) {
      fetchTelnyxNumbers();
      fetchTelnyxCredentials();
    }
  }, [isAdmin]);

  const fetchProfiles = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      console.error('Error fetching profiles:', error);
    } else {
      setProfiles(data ?? []);
    }
    setLoading(false);
  };

  const fetchTelnyxNumbers = async () => {
    setNumbersLoading(true);
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/telnyx/phone-numbers', {
      headers: {
        Authorization: `Bearer ${session?.access_token || ''}`,
      },
    });
    if (res.ok) {
      const result = await res.json();
      setTelnyxNumbers(result.data || []);
    }
    setNumbersLoading(false);
  };

  const fetchTelnyxCredentials = async () => {
    setCredentialsLoading(true);
    const res = await authFetch('/api/telnyx/credentials');
    if (res.ok) {
      const result = await res.json();
      setTelnyxCredentials(result.data || []);
    }
    setCredentialsLoading(false);
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      setInviteError('Email is required');
      return;
    }
    setInviting(true);
    setInviteError('');
    setInviteSuccess('');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/invite', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session?.access_token || ''}`,
      },
      body: JSON.stringify({ email: inviteEmail.trim(), name: inviteName.trim(), role: inviteRole }),
    });
    const data = await res.json();
    if (!res.ok) {
      setInviteError(data.error || 'Failed to send invitation');
      setInviting(false);
      return;
    }
    setInviteSuccess(data.message);
    setInviteEmail('');
    setInviteName('');
    setInviting(false);
    if (data.password) setInvitePassword(data.password);
    fetchProfiles();
  };

  const handleRemove = async (profileId: string, email: string) => {
    if (!confirm(`Remove ${email} from the team? This cannot be undone.`)) return;
    setRemovingId(profileId);
    setRemoveError('');
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch('/api/remove-member', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session?.access_token || ''}`,
      },
      body: JSON.stringify({ userId: profileId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setRemoveError(data.error || 'Failed to remove');
      setRemovingId(null);
      return;
    }
    fetchProfiles();
    setRemovingId(null);
  };

  const handleCallerIdChange = (profileId: string, callerId: string | null) => {
    setProfiles(prev => prev.map(p =>
      p.id === profileId ? { ...p, caller_id_number: callerId } : p
    ));
  };

  const handleCredentialChange = (profileId: string, credentialId: string | null) => {
    setProfiles(prev => prev.map(p =>
      p.id === profileId ? { ...p, telnyx_credential_id: credentialId } : p
    ));
  };

  const currentUserProfile = profiles.find(p => p.id === user?.id);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-[11.5px] text-ink-2 mt-0.5">Manage your team and account settings.</p>
      </div>

      {/* Current User Card */}
      <div className="panel p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-primary flex items-center justify-center text-foreground font-bold">
            {user?.email?.charAt(0).toUpperCase() ?? '?'}
          </div>
          <div>
            <h2 className="text-foreground font-semibold">{user?.email}</h2>
            <p className="text-[11.5px] text-ink-2">
              {currentUserProfile?.role === 'admin' ? 'Admin' : 'Member'} · Joined {
                currentUserProfile?.created_at
                  ? new Date(currentUserProfile.created_at).toLocaleDateString()
                  : 'N/A'
              }
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="note flex items-center gap-2 bg-primary/10 border-primary/30 text-lime">
            <Shield className="w-4 h-4 shrink-0" />
            <span>You are an admin. You can manage team members.</span>
          </div>
        )}
      </div>

      {/* Team Members */}
      {isAdmin && (
        <div className="panel">
          <div className="flex items-center justify-between gap-4 px-4 py-3 border-b border-border">
            <div>
              <div className="eyebrow">access</div>
              <h2 className="text-[14px] font-bold text-foreground flex items-center gap-2 mt-0.5">
                <Users className="w-4 h-4 text-ink-3" />
                team members
                <span className="text-[12px] font-normal text-ink-3">({profiles.length})</span>
              </h2>
            </div>
            <p className="text-[11px] text-ink-3 hidden sm:block">
              who can use the outreach tool, and which line each of them calls from
            </p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-3 py-12 text-ink-3 text-[11.5px]">
              <Spinner size="md" />
              loading team members...
            </div>
          ) : profiles.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-ink-3 text-[12px]">no team members yet</p>
            </div>
          ) : (
            <>
              <div className={`${TEAM_HEAD_GRID} px-4 py-2 bg-card border-b border-border`}>
                <div className="eyebrow">member</div>
                <div className="eyebrow">caller-id</div>
                <div className="eyebrow">credential</div>
                <div className="eyebrow text-right">action</div>
              </div>
              {profiles.map((profile) => (
                <TeamMemberRow
                  key={profile.id}
                  profile={profile}
                  isAdmin={isAdmin}
                  currentUserId={user?.id}
                  onRemove={handleRemove}
                  removingId={removingId}
                  telnyxNumbers={telnyxNumbers}
                  numbersLoading={numbersLoading}
                  telnyxCredentials={telnyxCredentials}
                  credentialsLoading={credentialsLoading}
                  onCallerIdChange={handleCallerIdChange}
                  onCredentialChange={handleCredentialChange}
                />
              ))}
              <div className="px-4 py-2.5 text-[11px] text-ink-2 border-t border-border">
                a member with no credential assigned cannot place calls
              </div>
            </>
          )}
        </div>
      )}

      {/* Non-admin info */}
      {!isAdmin && (
        <div className="note bg-amber/10 border-amber/30 p-5">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-amber flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-amber mb-1">Member Access</p>
              <p className="text-[11px] text-ink-2">
                You can view and update leads assigned to you. Contact an admin for access to team management features.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Invite Member */}
      {isAdmin && (
        <div className="panel p-5">
          <h2 className="text-[13px] font-bold text-foreground mb-1 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-muted" />
            Invite Team Member
          </h2>
          <p className="text-[11px] text-ink-2 mb-4">
            Add a new member to the team. A password will be generated for them.
          </p>
          {inviteError && (
            <div className="mb-3 flex items-center gap-2 p-3 bg-red/10 border border-red/30 rounded-lg">
              <AlertCircle className="w-4 h-4 text-red flex-shrink-0" />
              <p className="text-sm text-red">{inviteError}</p>
            </div>
          )}
          {inviteSuccess && (
            <div className="mb-3 flex items-center gap-2 p-3 bg-lime/10 border border-lime/30 rounded-lg">
              <CheckCircle className="w-4 h-4 text-lime flex-shrink-0" />
              <p className="text-sm text-lime">{inviteSuccess}</p>
              {invitePassword && (
                <div className="mt-1 flex items-center gap-2">
                  <code className="text-sm font-mono bg-secondary px-2 py-1 rounded text-foreground">{invitePassword}</code>
                  <button
                    type="button"
                    onClick={() => { navigator.clipboard.writeText(invitePassword); }}
                    className="text-xs text-accent hover:text-accent"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}
          <form onSubmit={handleInvite} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5 uppercase tracking-wide">
                Email Address
              </label>
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@company.com"
                className="w-full bg-card border border-border rounded-lg px-3 py-2.5 text-[11.5px] text-foreground placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5 uppercase tracking-wide">
                Full Name (optional)
              </label>
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="John Smith"
                className="w-full bg-card border border-border rounded-lg px-3 py-2.5 text-[11.5px] text-foreground placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-muted mb-1.5 uppercase tracking-wide">
                Role
              </label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as 'admin' | 'member')}
                className="w-full bg-card border border-border rounded-lg px-3 py-2.5 text-[11.5px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary transition"
              >
                <option value="member">Member (can view and update leads)</option>
                <option value="admin">Admin (full access)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={inviting || !inviteEmail.trim()}
              className="bg-primary text-primary-foreground hover:brightness-110 disabled:bg-card disabled:text-ink-2 disabled:border disabled:border-border font-bold rounded-lg px-4 py-2.5 text-sm transition disabled:cursor-not-allowed"
            >
              {inviting ? 'Adding...' : 'Add Team Member'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
