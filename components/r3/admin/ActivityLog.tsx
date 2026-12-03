'use client';

import { useCallback } from 'react';
import type { R3Api } from '@/lib/r3/api';
import { useR3Poll } from '@/lib/r3/hooks';
import type { R3AuditRow, R3ConsoleState } from '@/lib/r3/types';
import { Badge, EmptyState, ErrorBanner, fmtTime, Panel } from '../ui';

type Row = Record<string, unknown> | null;

function describe(row: R3AuditRow, team: (id: unknown) => string, lot: (id: unknown) => string): string {
  const n: Row = row.new_data;
  const o: Row = row.old_data;
  const d = n ?? o ?? {};
  switch (row.table_name) {
    case 'r3_bids':
      if (row.op === 'DELETE') return `${team(d.team_id)} bid removed (lot ${lot(d.challenge_id)} reset)`;
      return `${team(d.team_id)} bid ${d.amount} on lot ${lot(d.challenge_id)} (round ${d.bid_round})${o ? `, was ${o.amount}` : ''}`;
    case 'r3_answers':
      if (row.op === 'DELETE') return `${team(d.team_id)} answer removed (lot ${lot(d.challenge_id)} reset)`;
      if (o && n && o.verdict !== n.verdict) return `${team(d.team_id)} on lot ${lot(d.challenge_id)} marked ${n.verdict ?? 'unmarked'}`;
      return `${team(d.team_id)} answered lot ${lot(d.challenge_id)}: “${String(d.answer ?? '').slice(0, 60)}”`;
    case 'r3_lifelines':
      if (row.op === 'DELETE') return `${team(d.team_id)} ${d.kind} lifeline refunded (lot reset)`;
      return `${team(d.team_id)} bought ${d.kind === 'hint' ? 'a hint' : `+${d.extra_seconds}s`} on lot ${lot(d.challenge_id)} for ${d.cost}`;
    case 'r3_challenges': {
      if (row.op === 'INSERT') return `Lot ${d.seq} “${d.title}” created`;
      if (row.op === 'DELETE') return `Lot ${d.seq} “${d.title}” deleted`;
      if (o && n && o.status !== n.status) {
        const extra = n.status === 'awarded' && n.winner_team_id ? ` → ${team(n.winner_team_id)} for ${n.winning_bid}` : '';
        return `Lot ${d.seq}: ${o.status} → ${n.status}${extra}`;
      }
      if (o && n && o.bid_round !== n.bid_round) return `Lot ${d.seq}: tie, re-bid round ${n.bid_round}`;
      return `Lot ${d.seq} edited`;
    }
    case 'event_state': {
      if (!o || !n) return 'Event settings changed';
      const keys = Object.keys(n).filter((k) => k !== 'updated_at' && JSON.stringify(n[k]) !== JSON.stringify(o[k]));
      return keys.length ? `Settings: ${keys.map((k) => `${k} ${JSON.stringify(o[k])} → ${JSON.stringify(n[k])}`).join(', ')}` : 'Event state touched';
    }
    default:
      return `${row.table_name} ${row.op}`;
  }
}

/** Append-only audit trail for Round 3 (admin only). */
export function ActivityLog({ api, state }: { api: R3Api; state: R3ConsoleState }) {
  const fetcher = useCallback(() => api.auditLog(), [api]);
  const { data, error } = useR3Poll(fetcher, 4000);
  const team = (id: unknown) => state.teams.find((t) => t.team_id === id)?.code ?? `team ${String(id)}`;
  const lot = (id: unknown) => String(state.lots.find((l) => l.id === id)?.seq ?? id);

  return (
    <Panel title="Activity log · Round 3" actions={<span className="text-[11px] text-[#9C8F7D]">Newest first · refreshes every 4 s</span>}>
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {!data ? (
        <p className="text-sm text-[#9C8F7D]">Loading…</p>
      ) : data.length === 0 ? (
        <EmptyState>Nothing recorded yet.</EmptyState>
      ) : (
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="sticky top-0 bg-[#24211C]">
              <tr className="border-b border-[#51463A] bg-[#302B24] text-left text-xs font-semibold uppercase tracking-wide text-[#9C8F7D]">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">Who</th>
                <th className="py-2">What</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id} className="border-b border-[#51463A]/50 align-top">
                  <td className="py-1.5 pr-3 font-mono text-[#9C8F7D]">{fmtTime(row.at)}</td>
                  <td className="py-1.5 pr-3">
                    <Badge tone={row.actor_role === 'team' ? 'green' : row.actor_role === 'admin' ? 'gold' : 'muted'}>{row.actor_role ?? 'system'}</Badge>
                  </td>
                  <td className="py-1.5 text-[#EBD3AF]">{describe(row, team, lot)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
