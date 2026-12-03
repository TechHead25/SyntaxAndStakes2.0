'use client';

import { useState } from 'react';
import type { R3Api } from '@/lib/r3/api';
import type { R3ConsoleState } from '@/lib/r3/types';
import { useAction } from './console/useAction';
import { Badge, Button, credits, cx, EmptyState, Panel } from './ui';

function csv(rows: Array<Array<string | number>>): string {
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}

/** Final standings: points → correct solves → credits left (r3_leaderboard order). */
export function Leaderboard({ api, state, refresh }: { api: R3Api; state: R3ConsoleState; refresh: () => Promise<void> }) {
  const { busy, run } = useAction(refresh);
  const [showWinner, setShowWinner] = useState(false);
  const rows = [...state.teams].sort((a, b) => a.rank - b.rank || a.code.localeCompare(b.code));
  const allClosed = state.lots.length > 0 && state.lots.every((l) => l.status === 'closed');
  const crown = showWinner || allClosed;
  const winners = rows.filter((r) => r.rank === 1);
  const onProjector = state.event.board === 'r3';

  const download = () => {
    const body = csv([
      ['Rank', 'Code', 'Team', 'Points', 'Correct solves', 'Credits left', 'Lots won', 'Lifeline spend'],
      ...rows.map((r) => [r.rank, r.code, r.name, r.points, r.solves, r.wallet, r.lots_won, r.lifeline_spend]),
    ]);
    const url = URL.createObjectURL(new Blob([body], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'round3-leaderboard.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Panel
      title="Round 3 leaderboard"
      actions={
        <>
          <Button size="sm" onClick={download} disabled={rows.length === 0}>
            CSV
          </Button>
          <Button size="sm" onClick={() => setShowWinner((v) => !v)} disabled={allClosed}>
            {crown ? 'Winner shown' : 'Show winner'}
          </Button>
          {onProjector ? (
            <Button size="sm" busy={busy === 'board'} onClick={() => void run('board', () => api.setBoard(null), 'Leaderboard hidden from projector')}>
              Hide from projector
            </Button>
          ) : (
            <Button size="sm" variant="primary" busy={busy === 'board'} onClick={() => void run('board', () => api.setBoard('r3'), 'Round 3 board is on the projector')}>
              Publish to projector
            </Button>
          )}
        </>
      }
    >
      {onProjector ? (
        <p className="mb-3 text-xs text-[#70b895]">● Live on the projector and on every team screen.</p>
      ) : null}

      {crown && winners.length > 0 && winners[0].points > 0 ? (
        <div className="mb-4 rounded border-2 border-[#C6A269] bg-[#2b2418] p-5 text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
            {allClosed ? 'Champion' : 'Currently leading'}
          </p>
          <p className="mt-1 text-4xl font-bold text-[#C6A269]">
            {winners.map((w) => `${w.code} · ${w.name}`).join('  &  ')}
          </p>
          <p className="mt-1 font-mono text-[#EBD3AF]">
            {winners[0].points} pts · {winners[0].solves} solves · {credits(winners[0].wallet)} credits left
          </p>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState>No Round 3 teams yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <thead>
              <tr className="border-b border-[#51463A] bg-[#302B24] text-left text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
                <th className="py-2 pr-3">Rank</th>
                <th className="py-2 pr-3">Team</th>
                <th className="py-2 pr-3 text-right">Points</th>
                <th className="py-2 pr-3 text-right">Correct</th>
                <th className="py-2 pr-3 text-right">Credits left</th>
                <th className="py-2 text-right">Lots won</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.team_id} className={cx('border-b border-[#51463A]/60', crown && r.rank === 1 && r.points > 0 && 'bg-[#2b2418]')}>
                  <td className="py-2 pr-3 font-mono text-lg font-bold text-[#C6A269]">{r.rank}</td>
                  <td className="py-2 pr-3">
                    <span className="font-mono font-bold text-[#EBD3AF]">{r.code}</span>{' '}
                    <span className="text-[#9C8F7D]">{r.name}</span>{' '}
                    {crown && r.rank === 1 && r.points > 0 ? <Badge tone="gold">Winner</Badge> : null}
                  </td>
                  <td className="py-2 pr-3 text-right font-mono text-lg font-bold text-[#EBD3AF]">{r.points}</td>
                  <td className="py-2 pr-3 text-right font-mono">{r.solves}</td>
                  <td className="py-2 pr-3 text-right font-mono">{credits(r.wallet)}</td>
                  <td className="py-2 text-right font-mono">{r.lots_won}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[11px] text-[#9C8F7D]">Ranked by points, then correct solves, then unused credits.</p>
    </Panel>
  );
}
