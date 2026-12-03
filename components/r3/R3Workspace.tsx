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
import { Badge, ConfirmButton, credits, cx, ErrorBanner, StatusChip } from './ui';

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
    <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#9C8F7D]">
            {isAdmin ? (
              <>
                <Link href="/admin" className="hover:text-[#EBD3AF]">Control Centre</Link> / 03 / Auction
              </>
            ) : (
              'Score desk'
            )}
          </p>
          <h1 className="text-2xl font-black tracking-tight text-[#EBD3AF]">Round 3 · Ultimate Code Auction</h1>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {api.mode === 'mock' ? (
            <>
              <Badge tone="red">Mock data</Badge>
              {isAdmin ? (
                <ConfirmButton size="sm" variant="ghost" confirmLabel="Reset mock?" onConfirm={() => { resetR3Mock(); void refresh(); }}>
                  Reset mock
                </ConfirmButton>
              ) : null}
            </>
          ) : null}
          {stale || (error && data) ? <Badge tone="red">Reconnecting…</Badge> : data ? <Badge tone="green">Live</Badge> : null}
        </div>
      </div>

      {data ? <MonitorStrip state={data} now={now} offset={offset} /> : null}

      <nav className="mb-4 flex gap-1 overflow-x-auto border-b border-[#51463A]" aria-label="Round 3 sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cx(
              '-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-xs font-bold uppercase tracking-wider',
              tab === t.id ? 'border-[#C6A269] text-[#EBD3AF]' : 'border-transparent text-[#9C8F7D] hover:text-[#EBD3AF]',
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
        <p className="mt-6 text-[11px] text-[#6f6557]">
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

  const cell = 'border-r border-[#51463A] px-4 py-2 last:border-r-0';
  const k = 'block text-[10px] font-bold uppercase tracking-wider text-[#9C8F7D]';
  const v = 'block font-mono text-lg font-bold text-[#EBD3AF]';

  return (
    <div className="mb-4 grid grid-cols-2 border border-[#51463A] bg-[#24211C] sm:grid-cols-3 lg:grid-cols-6">
      <div className={cell}>
        <span className={k}>Live lot</span>
        <span className="flex items-center gap-2">
          <span className={v}>{live ? `#${live.seq}` : '—'}</span>
          {live ? <StatusChip status={live.status} /> : null}
        </span>
      </div>
      <div className={cell}>
        <span className={k}>{timer ? `${timer.label} timer` : 'Timer'}</span>
        <span className={cx(v, timer?.left !== null && timer?.left !== undefined && timer.left <= 10 && 'text-[#e0786e]')}>
          {timer && timer.left !== null ? `${String(Math.floor(timer.left / 60)).padStart(2, '0')}:${String(timer.left % 60).padStart(2, '0')}` : '—'}
          {paused ? <span className="ml-2 text-xs text-[#e0786e]">PAUSED</span> : null}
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
        <span className="mt-1 flex flex-wrap gap-1">
          <Badge tone={state.event.board === 'r3' ? 'green' : 'muted'}>{state.event.board ? `Board ${state.event.board.toUpperCase()}` : 'No board'}</Badge>
          {state.event.frozen ? <Badge tone="red">Frozen</Badge> : null}
          {state.settings.riddle_mode ? <Badge tone="gold">Riddles</Badge> : null}
        </span>
      </div>
    </div>
  );
}
