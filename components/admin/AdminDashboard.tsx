'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { Timer } from '@/components/Timer';
import { useToast } from '@/components/Toast';
import { EventTab } from '@/components/admin/EventTab';
import { StaffTab } from '@/components/admin/StaffTab';
import { TeamsTab } from '@/components/admin/TeamsTab';
import {
  getMockEventState,
  isDevMockEnabled,
  subscribeMockSync,
} from '@/lib/mock';
import type { ModuleRouteAvailability } from '@/lib/routes';
import { createClient } from '@/lib/supabase/client';
import { usePoll } from '@/lib/usePoll';
import type { DisplayState, EventStateRow, ProfileRow } from '@/lib/types';

export type AdminTab = 'event' | 'teams' | 'staff';

type PendingModuleView = {
  id: 'r1' | 'r2' | 'r3';
  title: string;
  owner: string;
  expectedPath: string;
  description: string;
};

const COMPETITION_MODULES: Array<{
  id: 'r1' | 'r2' | 'r3';
  label: string;
  href: string;
  availabilityKey: keyof Pick<
    ModuleRouteAvailability,
    'adminR1' | 'adminR2' | 'adminR3'
  >;
  owner: string;
  expectedPath: string;
  description: string;
}> = [
  {
    id: 'r1',
    label: '01 / Housie',
    href: '/admin/r1',
    availabilityKey: 'adminR1',
    owner: 'M3',
    expectedPath: 'app/admin/r1/page.tsx',
    description:
      'Question bank, decoy pool, grid generation, and print sheets.',
  },
  {
    id: 'r2',
    label: '02 / Chaos',
    href: '/admin/r2',
    availabilityKey: 'adminR2',
    owner: 'M4',
    expectedPath: 'app/admin/r2/page.tsx',
    description:
      'Theme catalog, twist drop schedule, judging assignments, and desk entry.',
  },
  {
    id: 'r3',
    label: '03 / Auction',
    href: '/admin/r3',
    availabilityKey: 'adminR3',
    owner: 'M5',
    expectedPath: 'app/admin/r3/page.tsx',
    description:
      'Auction lots, credit rules, bidding timers, and solve verification.',
  },
];

export interface AdminDashboardProps {
  profile: ProfileRow;
  devMockEnabled: boolean;
  initialTab?: AdminTab;
  routeAvailability?: Partial<ModuleRouteAvailability>;
}

function readTabFromLocation(): AdminTab {
  if (typeof window === 'undefined') return 'event';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'teams') return 'teams';
  if (param === 'staff') return 'staff';
  return 'event';
}

function formatActiveRound(round: number | undefined): string {
  if (round === 1) return '01 / Housie';
  if (round === 2) return '02 / Chaos';
  if (round === 3) return '03 / Auction';
  return 'Pre-Event';
}

export function AdminDashboard({
  profile,
  devMockEnabled,
  initialTab = 'event',
  routeAvailability = {},
}: AdminDashboardProps) {
  const router = useRouter();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [prevInitialTab, setPrevInitialTab] = useState<AdminTab>(initialTab);
  if (initialTab !== prevInitialTab) {
    setPrevInitialTab(initialTab);
    setActiveTab(initialTab);
  }
  const [pendingModule, setPendingModule] = useState<PendingModuleView | null>(
    null,
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [eventState, setEventState] = useState<EventStateRow | null>(null);
  const [eventStateError, setEventStateError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const {
    data: displayState,
    error: displayError,
    refresh: refreshDisplayState,
  } = usePoll<DisplayState>('display_state', undefined, 3000);

  const fetchEventState = useCallback(async () => {
    try {
      if (isDevMockEnabled()) {
        setEventState(getMockEventState());
        setEventStateError(null);
        return;
      }

      const supabase = createClient();
      const { data, error } = await supabase
        .from('event_state')
        .select('*')
        .eq('id', 1)
        .single();

      if (error) {
        throw new Error(error.message);
      }

      setEventState(data as EventStateRow);
      setEventStateError(null);
    } catch (err) {
      setEventStateError(
        err instanceof Error ? err.message : 'Failed to load event state',
      );
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchEventState();
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchEventState]);

  useEffect(() => {
    if (!displayState?.server_now) return;
    const id = window.setTimeout(() => {
      setLastSyncedAt(displayState.server_now);
    }, 0);
    return () => window.clearTimeout(id);
  }, [displayState?.server_now]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([refreshDisplayState(), fetchEventState()]);
  }, [fetchEventState, refreshDisplayState]);

  useEffect(() => {
    if (!devMockEnabled) return;
    return subscribeMockSync(() => {
      void handleRefreshAll();
    });
  }, [devMockEnabled, handleRefreshAll]);

  useEffect(() => {
    const handlePopState = () => {
      setPendingModule(null);
      setActiveTab(readTabFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [mobileMenuOpen]);

  const navigateToTab = (tab: AdminTab, e?: MouseEvent<HTMLAnchorElement>) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) {
      return;
    }
    e?.preventDefault();
    setPendingModule(null);
    setActiveTab(tab);
    setMobileMenuOpen(false);

    const nextUrl = tab === 'event' ? '/admin' : `/admin?tab=${tab}`;
    if (typeof window !== 'undefined') {
      const current = window.location.pathname + window.location.search;
      if (current !== nextUrl) {
        window.history.pushState({ tab }, '', nextUrl);
      }
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      if (!isDevMockEnabled()) {
        const supabase = createClient();
        const { error } = await supabase.auth.signOut();
        if (error) {
          toast.error(error.message);
          setSigningOut(false);
          return;
        }
      }
      router.replace('/login');
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sign out failed');
      setSigningOut(false);
    }
  };

  const activeError = displayError ?? eventStateError;
  const isStale = Boolean(activeError);
  const isPaused = Boolean(
    displayState?.event.paused_at ?? eventState?.paused_at,
  );
  const activeRound = displayState?.event.round ?? eventState?.round;

  const pageTitle = pendingModule
    ? pendingModule.title
    : activeTab === 'teams'
      ? 'Team Management'
      : activeTab === 'staff'
        ? 'Staff Accounts'
        : 'Event Control Centre';

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#24211C] text-[#EBD3AF]">
      <div className="space-y-6 p-4">
        {/* Wordmark */}
        <a
          href="/admin"
          onClick={(e) => navigateToTab('event', e)}
          className="block border-b border-[#51463A]/80 pb-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
        >
          <span className="ss-font-display block text-2xl leading-none tracking-wide text-[#EBD3AF]">
            SYNTAX &amp; <span className="text-[#C43D32]">STAKES</span>
          </span>
          <span className="mt-1 inline-block border border-[#C6A269]/70 px-1.5 py-0.5 font-mono text-xs font-bold tracking-widest text-[#C6A269]">
            2.0 · ADMIN
          </span>
        </a>

        {/* Navigation Groups */}
        <nav aria-label="Admin sidebar navigation" className="space-y-6">
          <div>
            <p className="px-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#9C8F7D]">
              Operations
            </p>
            <div className="mt-2 space-y-1">
              {(
                [
                  { id: 'event', label: 'Control Centre', href: '/admin' },
                  { id: 'teams', label: 'Teams', href: '/admin?tab=teams' },
                  { id: 'staff', label: 'Staff', href: '/admin?tab=staff' },
                ] as const
              ).map((item) => {
                const isActive = !pendingModule && activeTab === item.id;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => navigateToTab(item.id, e)}
                    className={`flex min-h-[44px] items-center rounded border-l-4 px-3 py-2 text-[15px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] ${
                      isActive
                        ? 'border-l-[#C6A269] bg-[#C43D32] text-[#EBD3AF]'
                        : 'border-l-transparent text-[#EBD3AF]/85 hover:bg-[#302B24] hover:text-[#EBD3AF]'
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          </div>

          <div>
            <p className="px-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#9C8F7D]">
              Competition
            </p>
            <div className="mt-2 space-y-1">
              {COMPETITION_MODULES.map((mod) => {
                const available = Boolean(routeAvailability[mod.availabilityKey]);
                const isSelected = pendingModule?.id === mod.id;

                if (available) {
                  return (
                    <Link
                      key={mod.id}
                      href={mod.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex min-h-[44px] items-center justify-between rounded border-l-4 border-l-transparent px-3 py-2 text-[15px] font-medium text-[#EBD3AF]/85 transition-colors hover:bg-[#302B24] hover:text-[#EBD3AF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
                    >
                      <span>{mod.label}</span>
                      <span className="text-xs text-[#9C8F7D]">→</span>
                    </Link>
                  );
                }

                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      setPendingModule({
                        id: mod.id,
                        title: mod.label,
                        owner: mod.owner,
                        expectedPath: mod.expectedPath,
                        description: mod.description,
                      });
                      setMobileMenuOpen(false);
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded border-l-4 px-3 py-2 text-left text-[15px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] ${
                      isSelected
                        ? 'border-l-[#C6A269] bg-[#302B24] text-[#C6A269]'
                        : 'border-l-transparent text-[#9C8F7D] hover:bg-[#302B24] hover:text-[#EBD3AF]'
                    }`}
                  >
                    <span>{mod.label}</span>
                    <span className="text-[11px] font-medium text-[#9C8F7D]">
                      Pending
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="px-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#9C8F7D]">
              Presentation
            </p>
            <div className="mt-2 space-y-1">
              <a
                href="/display"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center justify-between rounded border-l-4 border-l-transparent px-3 py-2 text-[15px] font-semibold text-[#C6A269] transition-colors hover:bg-[#302B24] hover:text-[#EBD3AF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]"
              >
                <span>Open Projector</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </nav>
      </div>

      {/* Bottom Authenticated User & Sign Out */}
      <div className="border-t border-[#51463A]/80 p-4">
        <div className="mb-3">
          <p className="truncate text-sm font-semibold text-[#EBD3AF]">
            {profile.display_name || 'Event Admin'}
          </p>
          <p className="text-xs font-medium text-[#9C8F7D]">
            Role: <span className="capitalize text-[#C6A269]">{profile.role}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="flex min-h-[44px] w-full items-center justify-center rounded border border-[#51463A] bg-[#171511] px-3 py-2 text-sm font-semibold text-[#EBD3AF] transition-colors hover:border-[#C43D32] hover:text-[#C43D32] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269] disabled:opacity-50"
        >
          {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#171511] text-[#EBD3AF]">
      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[#51463A]/80 lg:sticky lg:top-0 lg:block lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Collapsible Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside
            id="admin-sidebar-drawer"
            className="relative z-10 h-full w-64 border-r border-[#51463A] shadow-2xl"
          >
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Slim Top Operational Header */}
        <header className="sticky top-0 z-30 border-b border-[#51463A]/80 bg-[#171511]/95 px-4 py-3 backdrop-blur-xs sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
                aria-controls="admin-sidebar-drawer"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex min-h-[40px] items-center justify-center rounded border border-[#51463A] bg-[#24211C] px-3 text-sm font-semibold text-[#EBD3AF] hover:border-[#C6A269] lg:hidden"
              >
                Menu
              </button>

              <div>
                <h1 className="ss-font-display text-2xl leading-none tracking-wide text-[#EBD3AF]">
                  {pageTitle}
                </h1>
                <p className="mt-1 text-xs font-medium text-[#B8AA95]">
                  Active round:{' '}
                  <span className="font-semibold text-[#C6A269]">
                    {formatActiveRound(activeRound)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Compact Global Timer */}
              <div className="rounded border border-[#51463A]/80 bg-[#24211C] px-3 py-1.5">
                <Timer
                  label={displayState?.timer.label ?? 'Global Clock'}
                  endsAt={displayState?.timer.ends_at ?? null}
                  pausedAt={displayState?.timer.paused_at ?? null}
                  serverNow={displayState?.server_now ?? null}
                  syncServerClock={false}
                  size="compact"
                  theme="dark"
                />
              </div>

              {/* Event Running/Paused Pill */}
              <span
                className={`rounded border px-2.5 py-1 text-xs font-bold tracking-wide ${
                  isPaused
                    ? 'border-[#C43D32] bg-[#C43D32]/20 text-[#EBD3AF]'
                    : 'border-[#43866A] bg-[#43866A]/20 text-[#EBD3AF]'
                }`}
              >
                {isPaused ? 'Paused' : 'Running'}
              </span>

              {/* Connection Status */}
              <span
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold ${
                  isStale
                    ? 'border-[#C43D32] bg-[#C43D32]/15 text-[#EBD3AF]'
                    : displayState
                      ? devMockEnabled
                        ? 'border-[#C6A269]/60 bg-[#24211C] text-[#C6A269]'
                        : 'border-[#43866A]/70 bg-[#24211C] text-[#EBD3AF]'
                      : 'border-[#51463A] bg-[#24211C] text-[#9C8F7D]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isStale
                      ? 'bg-[#C43D32]'
                      : displayState
                        ? devMockEnabled
                          ? 'bg-[#C6A269]'
                          : 'bg-[#43866A]'
                        : 'bg-[#9C8F7D]'
                  }`}
                />
                {isStale
                  ? 'Stale'
                  : displayState
                    ? devMockEnabled
                      ? 'Mock (3s)'
                      : 'Live (3s)'
                    : 'Syncing'}
              </span>

              {lastSyncedAt ? (
                <span className="hidden font-mono text-xs tabular-nums text-[#9C8F7D] xl:inline">
                  {new Date(lastSyncedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => void handleRefreshAll()}
                className="min-h-[36px] rounded border border-[#51463A] bg-[#24211C] px-3 py-1 text-xs font-semibold text-[#EBD3AF] transition-colors hover:border-[#C6A269]"
              >
                Refresh
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
          {activeError ? (
            <div
              role="alert"
              className="mb-5 rounded border border-[#C43D32] bg-[#C43D32]/15 px-4 py-3 text-sm text-[#EBD3AF]"
            >
              <span className="font-bold text-[#C43D32]">
                Connection warning:{' '}
              </span>
              {activeError}. Showing last synchronized event state.
            </div>
          ) : null}

          {pendingModule ? (
            <section className="rounded border border-[#51463A] bg-[#24211C] p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#51463A]/70 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#C6A269]">
                    {devMockEnabled
                      ? 'Awaiting Integration (Development)'
                      : 'Module Pending Merge'}
                  </p>
                  <h2 className="ss-font-display mt-1 text-2xl text-[#EBD3AF]">
                    {pendingModule.title}
                  </h2>
                </div>
                <span className="rounded border border-[#C6A269]/60 bg-[#171511] px-3 py-1 font-mono text-xs text-[#C6A269]">
                  Owner: {pendingModule.owner}
                </span>
              </div>

              <p className="mt-4 text-sm leading-relaxed text-[#EBD3AF]/90">
                {pendingModule.description}
              </p>
              <p className="mt-2 text-xs text-[#B8AA95]">
                This route (<code className="font-mono text-[#EBD3AF]">{pendingModule.expectedPath}</code>) is not yet integrated into this branch. Once {pendingModule.owner} is merged, this sidebar item will link directly without requiring manual updates.
              </p>

              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => setPendingModule(null)}
                  className="min-h-[44px] rounded border border-[#C6A269] bg-[#C6A269] px-5 py-2 text-sm font-bold text-[#171511] hover:bg-[#D6B57E]"
                >
                  Return to Control Centre
                </button>
              </div>
            </section>
          ) : activeTab === 'event' ? (
            <EventTab
              displayState={displayState}
              eventState={eventState}
              isStale={isStale}
              onRefreshAll={handleRefreshAll}
            />
          ) : activeTab === 'teams' ? (
            <TeamsTab />
          ) : (
            <StaffTab />
          )}
        </main>
      </div>
    </div>
  );
}
