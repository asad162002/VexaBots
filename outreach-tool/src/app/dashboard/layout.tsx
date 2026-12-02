'use client';

import { useAuth } from '@/lib/auth-context';
import { CallProvider } from '@/components/queue/CallProvider';
import IncomingCallBanner from '@/components/calls/IncomingCallBanner';
import LineStatusChip from '@/components/calls/LineStatusChip';
import ConsoleBackground from '@/components/ui/ConsoleBackground';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Nav is grouped the way an operator moves through a shift: the pipeline first,
 * the calling surfaces second, then the admin and insight surfaces.
 */
type NavItem = {
  href: string;
  label: string;
  exact?: boolean;
  adminOnly?: boolean;
  hiddenFromMembers?: boolean;
};

const NAV_GROUPS: { group: string; items: NavItem[] }[] = [
  {
    group: 'Pipeline',
    items: [
      { href: '/dashboard', label: 'leads', exact: true, hiddenFromMembers: true },
      { href: '/dashboard/my-queue', label: 'my-queue' },
      { href: '/dashboard/follow-ups', label: 'follow-ups' },
      { href: '/dashboard/linkedin-leads', label: 'linkedin-leads', hiddenFromMembers: true },
      { href: '/dashboard/deleted-leads', label: 'deleted-leads', hiddenFromMembers: true },
    ],
  },
  {
    group: 'Calling',
    items: [
      { href: '/dashboard/calls', label: 'call-dialer', hiddenFromMembers: true },
      { href: '/dashboard/recordings', label: 'recordings', hiddenFromMembers: true },
    ],
  },
  {
    group: 'Data',
    items: [
      { href: '/dashboard/leads/new', label: 'add-lead' },
      { href: '/dashboard/import', label: 'import', adminOnly: true },
      { href: '/dashboard/assignment-log', label: 'assignment-log', adminOnly: true },
    ],
  },
  {
    group: 'Insight',
    items: [
      { href: '/dashboard/analytics', label: 'analytics' },
      { href: '/dashboard/activity-feed', label: 'activity-feed' },
      { href: '/dashboard/settings', label: 'settings' },
    ],
  },
];

function sectionLabel(pathname: string): string {
  if (pathname === '/dashboard') return 'leads';
  const seg = pathname.replace('/dashboard/', '').split('/')[0];
  return seg || 'leads';
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading, isAdmin, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      router.push('/');
    }
    // Members have their own calling surface in My Queue, and their own leads via
    // assignment, so the admin-only lead routes are the ones they never enter from.
    // /dashboard/leads/new is deliberately excluded: members add their own leads.
    const adminOnlyPaths = ['/dashboard/assignment-log', '/dashboard/import', '/dashboard/calls', '/dashboard/recordings'];
    const isCurrentAdminOnly = adminOnlyPaths.some(p => pathname.startsWith(p));
    if (!loading && user && isCurrentAdminOnly && !isAdmin) {
      router.push('/dashboard/my-queue');
    }
    if (!loading && user && !isAdmin && pathname === '/dashboard') {
      router.push('/dashboard/my-queue');
    }
  }, [user, loading, router, isAdmin, pathname]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <ConsoleBackground />
        <div className="relative z-10 eyebrow">initialising console...</div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const section = sectionLabel(pathname);

  return (
    <CallProvider>
      <ConsoleBackground />
      <div className="relative z-10 h-screen flex flex-col overflow-hidden">
        {/* top bar */}
        <header className="flex-none flex items-center gap-4 h-[42px] px-4 border-b border-border bg-background/80 backdrop-blur-md z-30">
          <Link href="/dashboard" className="flex items-center gap-2.5 shrink-0">
            <span className="w-5 h-5 grid place-items-center border border-primary text-primary text-[11px] font-bold rounded-[3px]">
              V
            </span>
            <span className="font-bold tracking-tight text-foreground">vexabots</span>
            <span className="text-[10.5px] tracking-[0.14em] uppercase text-ink-3">outreach</span>
          </Link>

          <div className="text-[11.5px] text-ink-2 truncate">
            / <span className="text-primary">{section}</span>
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-2 text-[10.5px] text-ink-2 border border-border rounded-[3px] px-2 py-1">
            <span className="w-1.5 h-1.5 rounded-full bg-primary shadow-[0_0_8px_var(--lime)]" />
            {isAdmin ? 'admin' : 'member'}
          </div>
        </header>

        <div className="flex flex-1 min-h-0">
          {/* sidebar */}
          <aside className="w-[196px] shrink-0 border-r border-border bg-secondary/60 backdrop-blur-sm flex flex-col min-h-0">
            <nav className="py-3 flex-1 overflow-y-auto">
              {NAV_GROUPS.map(({ group, items }) => {
                const visible = items.filter(item => {
                  if (isAdmin) return true;
                  if (item.adminOnly) return false;
                  if (item.hiddenFromMembers) return false;
                  return true;
                });
                if (visible.length === 0) return null;
                return (
                  <div key={group} className="mb-1">
                    <div className="eyebrow px-4 pt-3 pb-1.5">{group}</div>
                    {visible.map(item => {
                      const isActive = item.exact
                        ? pathname === item.href
                        : pathname.startsWith(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={`flex items-center gap-2 px-4 py-[7px] text-[12px] border-l-2 transition-colors ${
                            isActive
                              ? 'text-primary bg-primary/10 border-primary'
                              : 'text-ink-2 border-transparent hover:text-foreground hover:bg-card'
                          }`}
                        >
                          <span className="text-ink-3">{isActive ? '>' : '/'}</span>
                          {item.label}
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            <div className="flex-none border-t border-border px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="w-6 h-6 grid place-items-center text-[11px] font-bold rounded-[3px] bg-primary/15 text-primary">
                  {user.email?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11.5px] text-ink-2 truncate" title={user.email ?? ''}>
                    {user.email}
                  </p>
                  <p className="text-[10px] text-ink-3 uppercase tracking-[0.14em]">
                    {isAdmin ? 'admin' : 'member'}
                  </p>
                </div>
              </div>
              <button
                onClick={signOut}
                className="mt-2 w-full text-left text-[11.5px] text-ink-2 hover:text-red transition-colors"
              >
                [ sign out ]
              </button>
            </div>
          </aside>

          {/* main */}
          <main className="flex-1 min-w-0 overflow-y-auto">
            <div className="px-6 py-5">{children}</div>
          </main>
        </div>

        {/* status bar */}
        <footer className="flex-none flex items-center gap-5 h-[30px] px-4 border-t border-border bg-background/85 backdrop-blur-md z-30 text-[11px] text-ink-2">
          <span>
            section <span className="text-ink-2">{section}</span>
          </span>
          <span className="hidden sm:inline">
            role <span className="text-ink-2">{isAdmin ? 'admin' : 'member'}</span>
          </span>
          <span className="flex-1" />
          <LineStatusChip />
        </footer>
      </div>

      {/* One phone line for the whole dashboard, so an inbound call can be answered
          from any page, and one banner to answer it with. */}
      <IncomingCallBanner />
    </CallProvider>
  );
}
