'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { getR3StaffApi } from '@/lib/r3/api';
import { secondsLeft, useNow, useR3Poll } from '@/lib/r3/hooks';
import { isDevMockEnabled } from '@/lib/mock';
import { resetR3Mock } from '@/lib/r3/mock-engine';
import type { R3ConsoleState } from '@/lib/r3/types';
import { ActivityLog } from './admin/ActivityLog';
import { LotsEditor } from './admin/LotsEditor';
import { SettingsPanel } from './admin/SettingsPanel';
import { Console } from './console/Console';
import { Leaderboard } from './Leaderboard';
import { Badge, Button, ConfirmButton, credits, cx, ErrorBanner, LABEL, StatusChip } from './ui';

type Tab = 'live' | 'board' | 'lots' | 'settings' | 'log';

const TABS: Array<{ id: Tab; label: string; admin?: boolean }> = [
  { id: 'live', label: 'Live console' },
  { id: 'board', label: 'Leaderboard' },
  { id: 'lots', label: 'Lots', admin: true },
  { id: 'settings', label: 'Settings', admin: true },
  { id: 'log', label: 'Activity log', admin: true },
];

/**
 * Round 3 staff workspace. `role="admin"` (/admin/r3) adds the lot editor,
 * settings, freeze, activity log and lot reset on top of the console that the
 * auctioneer / score desk uses at /auctioneer.
 */
export function R3Workspace({ role }: { role: 'admin' | 'auctioneer' }) {
  const isAdmin = role === 'admin';
  const api = useMemo(() => getR3StaffApi(role), [role]);
  const [tab, setTab] = useState<Tab>('live');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const fetcher = useCallback(() => api.consoleState(selectedId), [api, selectedId]);
  const { data, error, loading, updatedAt, offset, refresh } = useR3Poll<R3ConsoleState>(fetcher, 2000, String(selectedId));
  const now = useNow();
  const stale = updatedAt !== null && now > 0 && now - updatedAt > 8000;

  const tabs = TABS.filter((t) => isAdmin || !t.admin);

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9C8F7D]">M5 — Round 3 Ultimate Code Auction</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#EBD3AF]">
            {isAdmin ? 'Round 3 Administration' : 'Score Desk'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {api.mode === 'mock' ? (
            <span className="rounded border border-[#C6A269] bg-[#C6A269]/15 px-2.5 py-1 text-xs font-semibold text-[#e0b96f]">
              Dev Mock Mode (NEXT_PUBLIC_USE_MOCKS=true)
            </span>
          ) : null}
          {stale || (error && data) ? (
            <span className="rounded border border-[#C43D32] bg-[#C43D32]/15 px-2.5 py-1 text-xs font-semibold text-[#f08072]">Reconnecting…</span>
          ) : data ? (
            <span className="rounded border border-[#43866a] bg-[#43866a]/20 px-2.5 py-1 text-xs font-semibold text-[#70b895]">Live · 2s</span>
          ) : null}
          {api.mode === 'mock' && isAdmin ? (
            <ConfirmButton size="sm" variant="secondary" confirmLabel="Reset mock?" onConfirm={() => { resetR3Mock(); void refresh(); }}>
              Reset mock
            </ConfirmButton>
          ) : null}
          <Button size="sm" onClick={() => void refresh()}>Refresh</Button>
        </div>
      </div>

      {data ? <MonitorStrip state={data} now={now} offset={offset} /> : null}

      <nav role="tablist" className="flex flex-wrap items-center gap-2 border-b border-[#51463A] pb-3" aria-label="Round 3 sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'whitespace-nowrap rounded px-3.5 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A269]',
              tab === t.id
                ? 'bg-[#C6A269] text-[#171511]'
                : 'rounded border border-[#51463A] bg-[#24211C] text-[#EBD3AF] hover:bg-[#302B24]',
            )}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {error && !data ? (
        <ErrorBanner>
          Could not load Round 3: {error}
          {error.toLowerCase().includes('r3_console_state') || error.toLowerCase().includes('function')
            ? ' — has supabase/m5_round3.sql been applied after schema.sql?'
            : ''}
        </ErrorBanner>
      ) : null}
      {loading && !data ? <p className="text-sm text-[#9C8F7D]">Loading Round 3…</p> : null}

      {data ? (
        <>
          {tab === 'live' ? (
            <Console api={api} state={data} isAdmin={isAdmin} selectedId={selectedId} onSelect={setSelectedId} refresh={refresh} now={now} offset={offset} />
          ) : null}
          {tab === 'board' ? <Leaderboard api={api} state={data} refresh={refresh} /> : null}
          {tab === 'lots' && isAdmin ? <LotsEditor api={api} state={data} refresh={refresh} /> : null}
          {tab === 'settings' && isAdmin ? <SettingsPanel api={api} state={data} refresh={refresh} /> : null}
          {tab === 'log' && isAdmin ? <ActivityLog api={api} state={data} /> : null}
        </>
      ) : null}

      {isDevMockEnabled() ? (
        <p className="text-xs text-[#9C8F7D]">
          Mock mode: open <Link className="underline" href="/team" target="_blank">/team</Link> in other tabs to play as teams. Every tab stays in sync.
        </p>
      ) : null}
    </main>
  );
}

/** At-a-glance status of the whole round. */
function MonitorStrip({ state, now, offset }: { state: R3ConsoleState; now: number; offset: number }) {
  const live = state.lots.find((l) => l.id === state.live_id) ?? null;
  const paused = state.event.paused_at;
  const timer =
    live?.status === 'bidding' ? { label: 'Bid', left: secondsLeft(live.bid_ends_at, now, offset, paused) }
      : live?.status === 'solving' ? { label: 'Solve', left: secondsLeft(live.solve_ends_at, now, offset, paused) }
        : null;
  const spent = state.teams.reduce((s, t) => s + (state.settings.credits - t.wallet), 0);
  const leader = [...state.teams].sort((a, b) => a.rank - b.rank)[0];

  const cell = 'min-w-0 rounded border border-[#51463A] bg-[#24211C] p-4';
  const k = cx('block', LABEL);
  const v = 'mt-1 block text-2xl font-bold tabular-nums text-[#EBD3AF]';

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
      <div className={cell}>
        <span className={k}>Live lot</span>
        <span className="flex items-center gap-2">
          <span className={cx(v, 'inline-block')}>{live ? `#${live.seq}` : '—'}</span>
          {live ? <StatusChip status={live.status} /> : null}
        </span>
      </div>
      <div className={cell}>
        <span className={k}>{timer ? `${timer.label} timer` : 'Timer'}</span>
        <span className={cx(v, 'font-mono', timer?.left !== null && timer?.left !== undefined && timer.left <= 10 && 'text-[#f08072]')}>
          {timer && timer.left !== null ? `${String(Math.floor(timer.left / 60)).padStart(2, '0')}:${String(timer.left % 60).padStart(2, '0')}` : '—'}
          {paused ? <span className="ml-2 text-xs font-semibold text-[#f08072]">Paused</span> : null}
        </span>
      </div>
      <div className={cell}>
        <span className={k}>Lots closed</span>
        <span className={v}>
          {state.lots.filter((l) => l.status === 'closed').length}/{state.lots.length}
        </span>
      </div>
      <div className={cell}>
        <span className={k}>Credits spent</span>
        <span className={v}>{credits(spent)}</span>
      </div>
      <div className={cell}>
        <span className={k}>Leader</span>
        <span className={v}>{leader && leader.points > 0 ? `${leader.code} · ${leader.points}` : '—'}</span>
      </div>
      <div className={cell}>
        <span className={k}>Projector / state</span>
        <span className="mt-2 flex flex-wrap gap-1">
          <Badge tone={state.event.board === 'r3' ? 'green' : 'muted'}>{state.event.board ? `Board ${state.event.board.toUpperCase()}` : 'No board'}</Badge>
          {state.event.frozen ? <Badge tone="red">Frozen</Badge> : null}
          {state.settings.riddle_mode ? <Badge tone="gold">Riddles</Badge> : null}
        </span>
      </div>
    </div>
  );
}
