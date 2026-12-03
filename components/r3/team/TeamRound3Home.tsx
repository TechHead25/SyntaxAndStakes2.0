'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useMemo, type ReactNode } from 'react';
import { getR3TeamApi } from '@/lib/r3/api';
import { useNow, useR3Poll } from '@/lib/r3/hooks';
import { getMockR3Teams } from '@/lib/r3/mock-engine';
import type { R3TeamState } from '@/lib/r3/types';
import { Badge } from '../ui';
import { TeamR3Panel } from './TeamR3Panel';

/**
 * /team switches to the Round 3 panel once Round 3 is the current round and
 * this team qualified; otherwise it shows `fallback` (the earlier rounds'
 * team screen). Polls every 2 s during Round 3 and every 10 s before it.
 */
export function TeamRound3Home({ fallback, mockTeamId }: { fallback: ReactNode; mockTeamId: number }) {
  const api = useMemo(() => getR3TeamApi(mockTeamId), [mockTeamId]);
  const fetcher = useCallback(() => api.teamState(), [api]);
  // Fast poll only while Round 3 is running for this team.
  const live = useR3Poll<R3TeamState>(
    fetcher,
    (d) => (d?.in_round3 && d.event.round === 3 ? 2000 : 10_000),
    String(mockTeamId),
  );
  const data = live.data;
  const isActive = !!data?.in_round3 && data.event.round === 3;
  const now = useNow();
  const offset = live.offset;
  const stale = isActive && live.updatedAt !== null && now > 0 && now - live.updatedAt > 8000;

  if (!data || !data.in_round3 || data.event.round !== 3) {
    return <>{fallback}</>;
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9C8F7D]">Round 3 · Ultimate Code Auction</p>
          <h1 className="mt-1 text-3xl font-bold text-[#EBD3AF]">
            {data.team.code} — {data.team.name}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {api.mode === 'mock' ? <MockTeamPicker current={mockTeamId} /> : null}
          {stale || live.error ? <Badge tone="red">Reconnecting…</Badge> : <Badge tone="green">Live</Badge>}
        </div>
      </header>
      <TeamR3Panel api={api} state={data} now={now} offset={offset} refresh={live.refresh} />
    </main>
  );
}

function MockTeamPicker({ current }: { current: number }) {
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 whitespace-nowrap text-xs text-[#9C8F7D]">
      <Badge tone="gold">Dev mock</Badge>
      Play as
      <select
        value={current}
        onChange={(e) => router.replace(`/team?team=${e.target.value}`)}
        className="h-8 rounded border border-[#51463A] bg-[#171511] px-2 text-sm text-[#EBD3AF] [color-scheme:dark] focus:border-[#C6A269] focus:outline-none"
      >
        {getMockR3Teams().map((t) => (
          <option key={t.id} value={t.id}>
            {t.code} · {t.name}
          </option>
        ))}
      </select>
    </label>
  );
}
