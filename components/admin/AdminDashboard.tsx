'use client';

import { useCallback, useEffect, useState } from 'react';
import { Header } from '@/components/Header';
import { EventTab } from '@/components/admin/EventTab';
import { StaffTab } from '@/components/admin/StaffTab';
import { TeamsTab } from '@/components/admin/TeamsTab';
import {
  getMockEventState,
  isDevMockEnabled,
} from '@/lib/mock';
import { createClient } from '@/lib/supabase/client';
import { usePoll } from '@/lib/usePoll';
import type { DisplayState, EventStateRow, ProfileRow } from '@/lib/types';

type AdminTab = 'event' | 'teams' | 'staff';

export interface AdminDashboardProps {
  profile: ProfileRow;
  devMockEnabled: boolean;
}

export function AdminDashboard({
  profile,
  devMockEnabled,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('event');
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
        err instanceof Error ? err.message : 'Failed to load event_state',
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

  const activeError = displayError ?? eventStateError;
  const isStale = Boolean(activeError);

  return (
    <div className="min-h-screen bg-neutral-100">
      <Header
        title="SYNTAX & STAKES 2.0"
        displayName={profile.display_name || 'Event Admin'}
        role={profile.role}
        timer={
          displayState
            ? {
                label: displayState.timer.label,
                endsAt: displayState.timer.ends_at,
                pausedAt: displayState.timer.paused_at,
                serverNow: displayState.server_now,
              }
            : null
        }
      />

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Control Bar: Tabs + Connection Status */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border border-neutral-300 bg-white px-4 py-3">
          <div role="tablist" aria-label="Admin sections" className="flex gap-2">
            {(
              [
                { id: 'event', label: 'EVENT' },
                { id: 'teams', label: 'TEAMS' },
                { id: 'staff', label: 'STAFF' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded border px-4 py-1.5 text-xs font-bold uppercase tracking-wider ${
                  activeTab === tab.id
                    ? 'border-neutral-950 bg-neutral-950 text-white'
                    : 'border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 hover:text-neutral-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            {devMockEnabled ? (
              <span className="rounded border border-amber-700 bg-amber-50 px-2.5 py-0.5 font-semibold uppercase tracking-wider text-amber-950">
                Dev Mock Fixtures
              </span>
            ) : null}

            <span
              className={`rounded border px-2.5 py-0.5 font-semibold uppercase tracking-wider ${
                isStale
                  ? 'border-red-700 bg-red-50 text-red-900'
                  : displayState
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-neutral-300 bg-neutral-100 text-neutral-700'
              }`}
            >
              {isStale
                ? 'Disconnected / Stale'
                : displayState
                  ? 'Live (3s poll)'
                  : 'Connecting…'}
            </span>

            {lastSyncedAt ? (
              <span className="font-mono text-[11px] text-neutral-500">
                Synced{' '}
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
              className="rounded border border-neutral-300 bg-white px-2.5 py-1 font-medium text-neutral-800 hover:bg-neutral-100"
            >
              Refresh
            </button>
          </div>
        </div>

        {activeError ? (
          <div
            role="alert"
            className="mb-6 rounded border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-950"
          >
            <span className="font-bold uppercase tracking-wider">
              Connection warning:
            </span>{' '}
            {activeError}. Showing last known state.
          </div>
        ) : null}

        {activeTab === 'event' ? (
          <EventTab
            displayState={displayState}
            eventState={eventState}
            onRefreshAll={handleRefreshAll}
          />
        ) : null}

        {activeTab === 'teams' ? <TeamsTab /> : null}

        {activeTab === 'staff' ? <StaffTab /> : null}
      </main>
    </div>
  );
}
